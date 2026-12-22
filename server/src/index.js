import 'dotenv/config';\nimport crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import pg from 'pg';
import { v2 as cloudinary } from 'cloudinary';

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL ? process.env.CLIENT_URL.split(',') : true }));
app.use(express.json({ limit: '2mb' }));

const pool = process.env.DATABASE_URL ? new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : undefined
}) : null;

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: true, legacyHeaders: false });
const dbRequired = (_req, res, next) => {
  if (!pool) return res.status(503).json({ error: 'Banco de dados ainda não configurado.' });
  next();
};
const signToken = user => jwt.sign(
  { sub: user.id, role: user.role },
  process.env.SESSION_SECRET || 'development-only-secret-change-before-deploy',
  { expiresIn: '7d' }
);
const authenticate = (req, res, next) => {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Faça login para continuar.' });
  try {
    req.auth = jwt.verify(token, process.env.SESSION_SECRET || 'development-only-secret-change-before-deploy');
    next();
  } catch { return res.status(401).json({ error: 'Sessão inválida ou expirada.' }); }
};
const adminOnly = (req, res, next) => req.auth?.role === 'admin'
  ? next() : res.status(403).json({ error: 'Acesso restrito ao administrador.' });
const activeSubscriber = async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT 1 FROM subscriptions WHERE user_id=$1 AND status='active' AND (current_period_end IS NULL OR current_period_end > NOW()) LIMIT 1",
      [req.auth.sub]
    );
    if (!result.rowCount) return res.status(402).json({ error: 'Assinatura mensal de R$ 5,00 necessária para usar este recurso.', code: 'SUBSCRIPTION_REQUIRED' });
    next();
  } catch (error) { next(error); }
};

app.get('/api/health', async (_req, res) => {
  let database = 'not_configured';
  if (pool) {
    try { await pool.query('SELECT 1'); database = 'connected'; }
    catch { database = 'error'; }
  }
  res.json({ status: 'ok', service: 'correio-animado-api', database });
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

app.get('/api/plans', dbRequired, async (_req, res, next) => {
  try {
    const result = await pool.query('SELECT id,name,price_cents,interval FROM plans WHERE active=TRUE ORDER BY price_cents');
    res.json({ plans: result.rows });
  } catch (error) { next(error); }
});

app.get('/api/templates', dbRequired, async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT id,title,category,description,thumbnail_url,media_type,premium FROM animations WHERE active=TRUE ORDER BY category,title'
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

app.post('/api/cards', dbRequired, authenticate, activeSubscriber, async (req, res, next) => {
  try {
    const recipient = String(req.body.recipientName || '').trim().slice(0,120);
    const sender = String(req.body.senderName || '').trim().slice(0,120);
    const message = String(req.body.message || '').trim();
    const animationId = req.body.animationId || null;
    if (!message || message.length > 3000) return res.status(400).json({ error: 'A mensagem deve ter entre 1 e 3000 caracteres.' });
    const token = crypto.randomUUID();
    const result = await pool.query(
      'INSERT INTO cards(user_id,animation_id,recipient_name,sender_name,message,settings,share_token) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,share_token,created_at',
      [req.auth.sub, animationId, recipient, sender, message, JSON.stringify(req.body.settings || {}), token]
    );
    res.status(201).json({ card: result.rows[0], shareUrl: `${process.env.PUBLIC_APP_URL || process.env.CLIENT_URL || ''}/surpresa/${token}` });
  } catch (error) { next(error); }
});

app.get('/api/cards/shared/:token', dbRequired, async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT c.recipient_name,c.sender_name,c.message,c.settings,c.rendered_mp4_url,c.rendered_gif_url,a.title AS animation_title,a.media_url,a.thumbnail_url FROM cards c LEFT JOIN animations a ON a.id=c.animation_id WHERE c.share_token=$1',
      [req.params.token]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Surpresa não encontrada.' });
    res.json({ card: result.rows[0] });
  } catch (error) { next(error); }
});

app.post('/api/admin/animations', dbRequired, authenticate, adminOnly, async (req, res, next) => {
  try {
    const title = String(req.body.title || '').trim();
    const category = String(req.body.category || '').trim();
    if (!title || !category) return res.status(400).json({ error: 'Título e categoria são obrigatórios.' });
    const result = await pool.query(
      'INSERT INTO animations(title,category,description,media_url,thumbnail_url,media_type,premium) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [title.slice(0,140),category.slice(0,80),String(req.body.description || '').slice(0,1000),req.body.mediaUrl || null,req.body.thumbnailUrl || null,req.body.mediaType || 'animation',Boolean(req.body.premium)]
    );
    res.status(201).json({ animation: result.rows[0] });
  } catch (error) { next(error); }
});

app.post('/api/admin/media/signature', dbRequired, authenticate, adminOnly, (req, res) => {
  if (!process.env.CLOUDINARY_API_SECRET || !process.env.CLOUDINARY_CLOUD_NAME) {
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
