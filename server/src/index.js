import 'dotenv/config';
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

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Erro interno do servidor.' });
});

const port = Number(process.env.PORT || 3333);
app.listen(port, () => console.log(`Correio Animado API listening on ${port}`));
