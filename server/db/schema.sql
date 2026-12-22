CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'subscriber' CHECK (role IN ('subscriber','admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(80) NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  interval VARCHAR(20) NOT NULL DEFAULT 'month',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES plans(id),
  provider VARCHAR(40) NOT NULL DEFAULT 'mercado_pago',
  provider_subscription_id TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  current_period_end TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS animations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(140) NOT NULL,
  category VARCHAR(80) NOT NULL,
  description TEXT,
  media_url TEXT,
  thumbnail_url TEXT,
  media_type VARCHAR(20) NOT NULL DEFAULT 'animation',
  premium BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  animation_id UUID REFERENCES animations(id) ON DELETE SET NULL,
  recipient_name VARCHAR(120),
  sender_name VARCHAR(120),
  message TEXT NOT NULL,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  share_token TEXT UNIQUE,
  rendered_mp4_url TEXT,
  rendered_gif_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(160) NOT NULL,
  asset_type VARCHAR(30) NOT NULL,
  cloudinary_public_id TEXT,
  secure_url TEXT NOT NULL,
  licensed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO plans (name, price_cents, interval)
SELECT 'Essencial', 399, 'month'
WHERE NOT EXISTS (SELECT 1 FROM plans WHERE name = 'Essencial');

INSERT INTO plans (name, price_cents, interval)
SELECT 'Especial', 599, 'month'
WHERE NOT EXISTS (SELECT 1 FROM plans WHERE name = 'Especial');
