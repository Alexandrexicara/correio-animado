import 'dotenv/config';
import crypto from 'node:crypto';
import { verifyWebhookSignature } from './security/mercadopago.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import pg from 'pg';
import { v2 as cloudinary } from 'cloudinary';

const app = express();
app.set('trust proxy', 1);
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173').split(',').map(value => value.trim()).filter(Boolean);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: (origin, callback) => {
  if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
  return callback(new Error('Origem não autorizada pelo CORS.'));
} }));
app.use(express.json({ limit: '2mb' }));

const pool = process.env.DATABASE_URL ? new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : undefined
}) : null;

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

const publicAppUrl = () => String(process.env.PUBLIC_APP_URL || process.env.CLIENT_URL || '').replace(/\/+$/, '');

const isOwnCloudinaryUrl = value => {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' && url.hostname === 'res.cloudinary.com' &&
      Boolean(process.env.CLOUDINARY_CLOUD_NAME) &&
      url.pathname.startsWith(`/${process.env.CLOUDINARY_CLOUD_NAME}/`);
  } catch { return false; }
};

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: true, legacyHeaders: false });
const dbRequired = (_req, res, next) => {
  if (!pool) return res.status(503).json({ error: 'Banco de dados ainda não configurado.' });
  next();
};
const getSessionSecret = () => {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32 || secret === 'use-a-long-random-secret-at-least-32-characters') {
    throw new Error('SESSION_SECRET deve ter pelo menos 32 caracteres aleatórios.');
  }
  return secret;
};
const signToken = user => jwt.sign({ sub: user.id, role: user.role }, getSessionSecret(), { expiresIn: '7d' });
const authenticate = (req, res, next) => {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Faça login para continuar.' });
  try {
    req.auth = jwt.verify(token, getSessionSecret());
    next();
  } catch { return res.status(401).json({ error: 'Sessão inválida ou expirada.' }); }
};
const adminOnly = (req, res, next) => req.auth?.role === 'admin'
  ? next() : res.status(403).json({ error: 'Acesso restrito ao administrador.' });
const activeSubscriber = async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT 1 FROM subscriptions WHERE user_id=$1 AND status IN ('active','cancelled','paused') AND current_period_end > NOW() LIMIT 1",
      [req.auth.sub]
    );
    if (!result.rowCount) return res.status(402).json({ error: 'Assinatura mensal de R$ 5,00 necessária para usar este recurso.', code: 'SUBSCRIPTION_REQUIRED' });
    next();
  } catch (error) { next(error); }
};


const recordMercadoPagoEvent = async (req, topic, resourceId, details) => {
  const requestId = String(req.headers['x-request-id'] || 'no-request-id');
  const eventId = `${requestId}:${topic}:${resourceId}`;
  await pool.query(
    `INSERT INTO payment_events(provider,provider_event_id,event_type,payload,processed_at)
     VALUES('mercado_pago',$1,$2,$3,NOW()) ON CONFLICT(provider_event_id) DO NOTHING`,
    [eventId,topic,JSON.stringify(details)]
  );
};

const verifyMercadoPagoSignature = (req) => verifyWebhookSignature(req, process.env.MERCADOPAGO_WEBHOOK_SECRET);

app.post('/api/subscriptions/checkout', dbRequired, authenticate, authLimiter, async (req, res, next) => {
  try {
    if (!process.env.MERCADOPAGO_ACCESS_TOKEN || !process.env.PUBLIC_APP_URL) {
      return res.status(503).json({ error: 'Mercado Pago ainda não está configurado no servidor.' });
    }
    const userResult = await pool.query('SELECT id,email FROM users WHERE id=$1', [req.auth.sub]);
    if (!userResult.rowCount) return res.status(404).json({ error: 'Usuário não encontrado.' });
    const existing = await pool.query(
      `SELECT id,status,provider_subscription_id,current_period_end FROM subscriptions
       WHERE user_id=$1 AND provider='mercado_pago'
         AND status IN ('active','pending','cancelled','paused')
         AND (current_period_end IS NULL OR current_period_end > NOW())
       ORDER BY created_at DESC LIMIT 1`,
      [userResult.rows[0].id]
    );
    if (existing.rowCount && existing.rows[0].status === 'active') {
      return res.status(409).json({ error: 'Sua assinatura já está ativa.' });
    }
    if (existing.rowCount && ['cancelled','paused'].includes(existing.rows[0].status) && existing.rows[0].current_period_end) {
      return res.status(409).json({ error: 'Seu acesso atual continua válido até o fim do período já pago. Você poderá assinar novamente depois dessa data.' });
    }
    if (existing.rowCount && existing.rows[0].provider_subscription_id) {
      const pendingResponse = await fetch(`https://api.mercadopago.com/preapproval/${encodeURIComponent(existing.rows[0].provider_subscription_id)}`, {
        headers: { Authorization: `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}` }
      });
      const pendingData = await pendingResponse.json();
      if (pendingResponse.ok && pendingData.status === 'pending' && pendingData.init_point) {
        return res.json({ checkoutUrl: pendingData.init_point, subscriptionId: pendingData.id, status: pendingData.status });
      }
    }
    const planResult = await pool.query('SELECT id,price_cents FROM plans WHERE active=TRUE ORDER BY created_at DESC LIMIT 1');
    if (!planResult.rowCount || Number(planResult.rows[0].price_cents) !== 500) {
      return res.status(409).json({ error: 'O plano mensal de R$ 5,00 não está disponível.' });
    }
    const payload = {
      reason: 'Correio Animado - assinatura mensal',
      payer_email: userResult.rows[0].email,
      external_reference: userResult.rows[0].id,
      back_url: `${process.env.PUBLIC_APP_URL.replace(/\/$/, '')}/assinatura/retorno`,
      auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: 5, currency_id: 'BRL' },
      status: 'pending'
    };
    const response = await fetch('https://api.mercadopago.com/preapproval', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) {
      console.error('Mercado Pago subscription error:', data);
      return res.status(502).json({ error: 'Não foi possível iniciar a assinatura no Mercado Pago.' });
    }
    await pool.query(
      `INSERT INTO subscriptions(user_id,plan_id,provider,provider_subscription_id,status)
       VALUES($1,$2,'mercado_pago',$3,'pending')
       ON CONFLICT(provider_subscription_id) DO UPDATE SET status='pending'`,
      [userResult.rows[0].id, planResult.rows[0].id, String(data.id)]
    );
    res.status(201).json({ checkoutUrl: data.init_point, subscriptionId: data.id, status: data.status });
  } catch (error) { next(error); }
});

app.post('/api/webhooks/mercadopago', async (req, res) => {
  if (!verifyMercadoPagoSignature(req)) return res.status(401).json({ error: 'Assinatura do webhook inválida.' });
  if (!pool || !process.env.MERCADOPAGO_ACCESS_TOKEN) return res.status(503).json({ error: 'Integração indisponível.' });
  const topic = String(req.query.type || req.query.topic || req.body?.type || '');
  if (topic && !['subscription_preapproval','subscription_authorized_payment'].includes(topic)) return res.status(200).json({ received: true, ignored: true });
  const resourceId = String(req.query['data.id'] || req.body?.data?.id || '');
  if (!resourceId) return res.status(400).json({ error: 'Identificador do recurso ausente.' });
  try {
    if (topic === 'subscription_authorized_payment') {
      const paymentResponse = await fetch(`https://api.mercadopago.com/authorized_payments/${encodeURIComponent(resourceId)}`, {
        headers: { Authorization: `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}` }
      });
      const payment = await paymentResponse.json();
      if (!paymentResponse.ok) return res.status(502).json({ error: 'Não foi possível confirmar a cobrança da assinatura.' });
      if (!payment.preapproval_id) return res.status(202).json({ received: true, unmatched: true });
      const [local, preapprovalResponse] = await Promise.all([
        pool.query('SELECT id,user_id FROM subscriptions WHERE provider_subscription_id=$1',[String(payment.preapproval_id)]),
        fetch(`https://api.mercadopago.com/preapproval/${encodeURIComponent(payment.preapproval_id)}`, {
          headers: { Authorization: `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}` }
        })
      ]);
      const preapproval = await preapprovalResponse.json();
      if (!preapprovalResponse.ok) return res.status(502).json({ error: 'Não foi possível confirmar o estado da assinatura.' });
      if (!local.rowCount) return res.status(202).json({ received: true, unmatched: true });
      if (String(preapproval.external_reference) !== String(local.rows[0].user_id)) return res.status(403).json({ error: 'A referência do assinante não confere.' });
      const approvedCharge = payment.payment?.status === 'approved' &&
        Number(payment.transaction_amount) === 5 && payment.currency_id === 'BRL';
      const paymentStatus = preapproval.status === 'cancelled' ? 'cancelled'
        : preapproval.status === 'paused' ? 'paused'
        : preapproval.status !== 'authorized' ? 'pending'
        : approvedCharge ? 'active'
        : payment.payment?.status === 'pending' || payment.payment?.status === 'in_process' ? 'pending'
        : 'past_due';
      await pool.query("UPDATE subscriptions SET status=$1,current_period_end=CASE WHEN $1='active' THEN COALESCE($2,NOW()+INTERVAL '32 days') WHEN $1 IN ('cancelled','paused') THEN GREATEST(COALESCE(current_period_end,'-infinity'::timestamptz),COALESCE($2,NOW()+INTERVAL '32 days')) ELSE NULL END WHERE id=$3",[paymentStatus,preapproval.next_payment_date || null,local.rows[0].id]);
      await recordMercadoPagoEvent(req,topic,resourceId,{payment_status:payment.payment?.status,charge_status:payment.status,preapproval_id:payment.preapproval_id,amount:payment.transaction_amount,currency:payment.currency_id,status:paymentStatus});
      return res.json({ received: true, status: paymentStatus });
    }
    const response = await fetch(`https://api.mercadopago.com/preapproval/${encodeURIComponent(resourceId)}`, {
      headers: { Authorization: `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}` }
    });
    const subscription = await response.json();
    if (!response.ok) return res.status(502).json({ error: 'Não foi possível confirmar a assinatura no Mercado Pago.' });
    const allowedStatuses = new Set(['authorized', 'pending', 'paused', 'cancelled']);
    if (!allowedStatuses.has(subscription.status)) return res.status(202).json({ received: true, ignored: true });
    const local = await pool.query(
      'SELECT id,user_id,status FROM subscriptions WHERE provider_subscription_id=$1',
      [String(subscription.id)]
    );
    if (!local.rowCount) return res.status(202).json({ received: true, unmatched: true });
    if (String(subscription.external_reference) !== String(local.rows[0].user_id)) {
      return res.status(403).json({ error: 'A referência do assinante não confere.' });
    }
    // An "authorized" contract status does not prove that a recurring charge was paid.
    // Keep an already-active entitlement during routine authorization updates; new or
    // reactivated subscriptions remain pending until an approved charge webhook arrives.
    const status = subscription.status === 'authorized'
      ? (local.rows[0].status === 'active' ? 'active' : 'pending')
      : subscription.status === 'cancelled' ? 'cancelled' : subscription.status;
    await pool.query(
      "UPDATE subscriptions SET status=$1,current_period_end=CASE WHEN $1 IN ('active','cancelled','paused') THEN current_period_end ELSE NULL END WHERE id=$2",
      [status, local.rows[0].id]
    );
    await recordMercadoPagoEvent(req,topic || 'subscription_preapproval',resourceId,{subscription_status:subscription.status,local_status:status});
    res.json({ received: true, status });
  } catch (error) {
    console.error('Mercado Pago webhook processing error:', error);
    res.status(500).json({ error: 'Falha ao processar a notificação.' });
  }
});

app.post('/api/admin/bootstrap', dbRequired, authLimiter, async (req, res, next) => {
  const configuredEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const bootstrapToken = String(process.env.ADMIN_BOOTSTRAP_TOKEN || '');
  const suppliedToken = String(req.headers['x-admin-bootstrap-token'] || '');
  if (!configuredEmail || bootstrapToken.length < 32 || suppliedToken.length !== bootstrapToken.length) {
    return res.status(404).json({ error: 'Ativação inicial indisponível.' });
  }
  const expected = Buffer.from(bootstrapToken);
  const received = Buffer.from(suppliedToken);
  if (!crypto.timingSafeEqual(expected, received)) {
    return res.status(403).json({ error: 'Código de ativação inválido.' });
  }
  const email = String(req.body.email || '').trim().toLowerCase();
  if (email !== configuredEmail) return res.status(403).json({ error: 'Este e-mail não está autorizado para a ativação inicial.' });
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('correio-animado-first-admin'))");
    const admins = await client.query("SELECT 1 FROM users WHERE role='admin' LIMIT 1");
    if (admins.rowCount) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'O administrador inicial já foi ativado.' });
    }
    const promoted = await client.query(
      "UPDATE users SET role='admin' WHERE email=$1 RETURNING id,name,email,role,created_at",
      [configuredEmail]
    );
    if (!promoted.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Crie primeiro uma conta normal com o e-mail autorizado e tente novamente.' });
    }
    await client.query('COMMIT');
    return res.json({ user: promoted.rows[0], token: signToken(promoted.rows[0]), message: 'Administrador inicial ativado. Remova ADMIN_BOOTSTRAP_TOKEN das variáveis do servidor.' });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    return next(error);
  } finally {
    client?.release();
  }
});

app.get('/api/health', async (_req, res) => {
  let database = 'not_configured';
  if (pool) {
    try { await pool.query('SELECT 1'); database = 'connected'; }
    catch { database = 'error'; }
  }
  const healthy = database === 'connected';
  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    service: 'correio-animado-api',
    database,
    integrations: {
      cloudinary: Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET),
      mercadoPago: Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN),
      webhook: Boolean(process.env.MERCADOPAGO_WEBHOOK_SECRET),
      publicUrl: Boolean(process.env.PUBLIC_APP_URL)
    }
  });
});

app.post('/api/auth/register', authLimiter, dbRequired, async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (name.length < 2 || name.length > 120) return res.status(400).json({ error: 'Informe seu nome.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) return res.status(400).json({ error: 'E-mail inválido.' });
    if (password.length < 8 || password.length > 128) return res.status(400).json({ error: 'A senha deve ter entre 8 e 128 caracteres.' });
    const passwordHash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      'INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) RETURNING id,name,email,role,created_at',
      [name, email, passwordHash]
    );
    const user = result.rows[0];
    res.status(201).json({ user, token: signToken(user), subscription: { status: 'inactive' } });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Este e-mail já possui cadastro.' });
    next(error);
  }
});

app.post('/api/auth/login', authLimiter, dbRequired, async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const result = await pool.query('SELECT id,name,email,role,password_hash FROM users WHERE email=$1', [email]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
    delete user.password_hash;
    res.json({ user, token: signToken(user) });
  } catch (error) { next(error); }
});

app.get('/api/me', dbRequired, authenticate, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT u.id,u.name,u.email,u.role,
       COALESCE((SELECT s.status FROM subscriptions s WHERE s.user_id=u.id ORDER BY s.created_at DESC LIMIT 1),'inactive') AS subscription_status,
       (SELECT s.current_period_end FROM subscriptions s WHERE s.user_id=u.id ORDER BY s.created_at DESC LIMIT 1) AS subscription_ends_at
       FROM users u WHERE u.id=$1`, [req.auth.sub]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Usuário não encontrado.' });
    res.json({ user: result.rows[0] });
  } catch (error) { next(error); }
});

app.post('/api/subscriptions/cancel', dbRequired, authenticate, async (req, res, next) => {
  try {
    if (!process.env.MERCADOPAGO_ACCESS_TOKEN) return res.status(503).json({ error: 'Mercado Pago ainda não está configurado.' });
    const local = await pool.query(
      `SELECT id,provider_subscription_id FROM subscriptions
       WHERE user_id=$1 AND provider='mercado_pago' AND status IN ('active','authorized','pending','paused','past_due')
       ORDER BY created_at DESC LIMIT 1`,
      [req.auth.sub]
    );
    if (!local.rowCount || !local.rows[0].provider_subscription_id) return res.status(404).json({ error: 'Nenhuma assinatura cancelável foi encontrada.' });
    const response = await fetch(`https://api.mercadopago.com/preapproval/${encodeURIComponent(local.rows[0].provider_subscription_id)}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'cancelled' })
    });
    const data = await response.json();
    if (!response.ok || data.status !== 'cancelled') return res.status(502).json({ error: 'O Mercado Pago não confirmou o cancelamento.' });
    await pool.query("UPDATE subscriptions SET status='cancelled' WHERE id=$1",[local.rows[0].id]);
    res.json({ cancelled: true, status: 'cancelled' });
  } catch (error) { next(error); }
});

app.get('/api/subscriptions/me', dbRequired, authenticate, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT s.status,s.current_period_end,s.created_at,p.name AS plan_name,p.price_cents
       FROM subscriptions s JOIN plans p ON p.id=s.plan_id
       WHERE s.user_id=$1 ORDER BY s.created_at DESC LIMIT 1`,
      [req.auth.sub]
    );
    res.json({ subscription: result.rows[0] || { status: 'inactive' } });
  } catch (error) { next(error); }
});

app.get('/api/plans', dbRequired, async (_req, res, next) => {
  try {
    const result = await pool.query('SELECT id,name,price_cents,interval FROM plans WHERE active=TRUE ORDER BY price_cents');
    res.json({ plans: result.rows });
  } catch (error) { next(error); }
});

app.get('/api/templates', dbRequired, async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT id,title,category,description,media_url,thumbnail_url,media_type,premium FROM animations WHERE active=TRUE ORDER BY category,title'
    );
    res.json({ items: result.rows });
  } catch (error) { next(error); }
});

app.get('/api/admin/overview', dbRequired, authenticate, adminOnly, async (_req, res, next) => {
  try {
    const [users, subscribers, cards, animations] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS total FROM users'),
      pool.query("SELECT COUNT(*)::int AS total FROM subscriptions WHERE status='active'"),
      pool.query('SELECT COUNT(*)::int AS total FROM cards'),
      pool.query('SELECT COUNT(*)::int AS total FROM animations WHERE active=TRUE')
    ]);
    res.json({ users: users.rows[0].total, activeSubscribers: subscribers.rows[0].total, cards: cards.rows[0].total, animations: animations.rows[0].total });
  } catch (error) { next(error); }
});

app.post('/api/media/signature', dbRequired, authenticate, activeSubscriber, (req, res) => {
  if (!process.env.CLOUDINARY_API_SECRET || !process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY) {
    return res.status(503).json({ error: 'Cloudinary ainda não está configurado no servidor.' });
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = `correio-animado/cards/${req.auth.sub}`;
  const signature = cloudinary.utils.api_sign_request({ timestamp, folder }, process.env.CLOUDINARY_API_SECRET);
  res.json({ timestamp, folder, signature, cloudName: process.env.CLOUDINARY_CLOUD_NAME, apiKey: process.env.CLOUDINARY_API_KEY });
});

app.post('/api/cards', dbRequired, authenticate, activeSubscriber, async (req, res, next) => {
  try {
    const recipient = String(req.body.recipientName || '').trim().slice(0,120);
    const sender = String(req.body.senderName || '').trim().slice(0,120);
    const message = String(req.body.message || '').trim();
    const animationId = req.body.animationId || null;
    const mediaUrl = req.body.mediaUrl || null;
    const audioUrl = req.body.audioUrl || null;
    const mediaType = ['video','image','audio'].includes(req.body.mediaType) ? req.body.mediaType : null;
    if (mediaUrl && (!isOwnCloudinaryUrl(mediaUrl) || !mediaType)) return res.status(400).json({ error: 'Mídia inválida. Envie uma imagem ou vídeo pelo upload da plataforma.' });
    if (audioUrl && !isOwnCloudinaryUrl(audioUrl)) return res.status(400).json({ error: 'Áudio inválido. Envie o arquivo pelo upload da plataforma.' });
    if (!message || message.length > 3000) return res.status(400).json({ error: 'A mensagem deve ter entre 1 e 3000 caracteres.' });
    if (animationId) {
      const animation = await pool.query('SELECT 1 FROM animations WHERE id=$1 AND active=TRUE', [animationId]);
      if (!animation.rowCount) return res.status(404).json({ error: 'Este modelo não está disponível no catálogo.' });
    }
    const token = crypto.randomUUID();
    const result = await pool.query(
      'INSERT INTO cards(user_id,animation_id,recipient_name,sender_name,message,settings,share_token,uploaded_media_url,uploaded_media_type,uploaded_audio_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id,share_token,created_at',
      [req.auth.sub, animationId, recipient, sender, message, JSON.stringify(req.body.settings || {}), token, mediaUrl, mediaType, audioUrl || (mediaType === 'audio' ? mediaUrl : null)]
    );
    res.status(201).json({ card: result.rows[0], shareUrl: `${publicAppUrl()}/surpresa/${token}` });
  } catch (error) { next(error); }
});

app.get('/api/cards/mine', dbRequired, authenticate, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id,recipient_name,sender_name,message,share_token,uploaded_media_type,created_at
       FROM cards WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100`,
      [req.auth.sub]
    );
    const baseUrl = publicAppUrl();
    res.json({ items: result.rows.map(card => ({ ...card, shareUrl: `${baseUrl}/surpresa/${card.share_token}` })) });
  } catch (error) { next(error); }
});

app.get('/api/cards/shared/:token', dbRequired, async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT c.recipient_name,c.sender_name,c.message,c.settings,c.rendered_mp4_url,c.rendered_gif_url,c.uploaded_media_url,c.uploaded_media_type,c.uploaded_audio_url,a.title AS animation_title,a.media_url,a.thumbnail_url FROM cards c LEFT JOIN animations a ON a.id=c.animation_id WHERE c.share_token=$1',
      [req.params.token]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Surpresa não encontrada.' });
    res.json({ card: result.rows[0] });
  } catch (error) { next(error); }
});

app.get('/api/admin/payments', dbRequired, authenticate, adminOnly, async (_req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT provider_event_id,event_type,payload,processed_at,created_at FROM payment_events WHERE provider=$1 ORDER BY created_at DESC LIMIT 200',
      ['mercado_pago']
    );
    res.json({ items: result.rows });
  } catch (error) { next(error); }
});

app.get('/api/admin/subscriptions', dbRequired, authenticate, adminOnly, async (_req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT u.name,u.email,s.status,s.provider_subscription_id,s.current_period_end,s.created_at,p.name AS plan_name,p.price_cents
       FROM subscriptions s JOIN users u ON u.id=s.user_id JOIN plans p ON p.id=s.plan_id
       ORDER BY s.created_at DESC LIMIT 500`
    );
    res.json({ items: result.rows });
  } catch (error) { next(error); }
});

app.get('/api/admin/animations', dbRequired, authenticate, adminOnly, async (_req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT id,title,category,description,media_url,thumbnail_url,media_type,premium,active,created_at FROM animations ORDER BY category,title'
    );
    res.json({ items: result.rows });
  } catch (error) { next(error); }
});

app.patch('/api/admin/animations/:id', dbRequired, authenticate, adminOnly, async (req, res, next) => {
  try {
    if ((req.body.mediaUrl && !isOwnCloudinaryUrl(req.body.mediaUrl)) || (req.body.thumbnailUrl && !isOwnCloudinaryUrl(req.body.thumbnailUrl))) return res.status(400).json({ error: 'Os arquivos do catálogo devem estar no Cloudinary configurado.' });
    const result = await pool.query(
      `UPDATE animations SET
       title=COALESCE($1,title),category=COALESCE($2,category),description=COALESCE($3,description),
       media_url=COALESCE($4,media_url),thumbnail_url=COALESCE($5,thumbnail_url),
       media_type=COALESCE($6,media_type),premium=COALESCE($7,premium),active=COALESCE($8,active)
       WHERE id=$9 RETURNING *`,
      [req.body.title ?? null,req.body.category ?? null,req.body.description ?? null,
       req.body.mediaUrl ?? null,req.body.thumbnailUrl ?? null,req.body.mediaType ?? null,
       req.body.premium ?? null,req.body.active ?? null,req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Modelo não encontrado.' });
    res.json({ animation: result.rows[0] });
  } catch (error) { next(error); }
});

app.post('/api/admin/animations', dbRequired, authenticate, adminOnly, async (req, res, next) => {
  try {
    const title = String(req.body.title || '').trim();
    const category = String(req.body.category || '').trim();
    const mediaUrl = req.body.mediaUrl || null;
    const thumbnailUrl = req.body.thumbnailUrl || null;
    if ((mediaUrl && !isOwnCloudinaryUrl(mediaUrl)) || (thumbnailUrl && !isOwnCloudinaryUrl(thumbnailUrl))) return res.status(400).json({ error: 'Os arquivos do catálogo devem estar no Cloudinary configurado.' });
    if (!title || !category) return res.status(400).json({ error: 'Título e categoria são obrigatórios.' });
    const result = await pool.query(
      'INSERT INTO animations(title,category,description,media_url,thumbnail_url,media_type,premium) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [title.slice(0,140),category.slice(0,80),String(req.body.description || '').slice(0,1000),mediaUrl,thumbnailUrl,req.body.mediaType || 'animation',Boolean(req.body.premium)]
    );
    res.status(201).json({ animation: result.rows[0] });
  } catch (error) { next(error); }
});

app.post('/api/admin/media/signature', dbRequired, authenticate, adminOnly, (req, res) => {
  if (!process.env.CLOUDINARY_API_SECRET || !process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY) {
    return res.status(503).json({ error: 'Cloudinary ainda não configurado.' });
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = 'correio-animado';
  const signature = cloudinary.utils.api_sign_request({ timestamp, folder }, process.env.CLOUDINARY_API_SECRET);
  res.json({ timestamp, folder, signature, cloudName: process.env.CLOUDINARY_CLOUD_NAME, apiKey: process.env.CLOUDINARY_API_KEY });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Erro interno do servidor.' });
});

const port = Number(process.env.PORT || 3333);
app.listen(port, () => console.log(`Correio Animado API listening on ${port}`));
