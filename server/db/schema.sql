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
  provider_subscription_id TEXT UNIQUE,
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

ALTER TABLE cards ADD COLUMN IF NOT EXISTS uploaded_media_url TEXT;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS uploaded_media_type VARCHAR(20);
ALTER TABLE cards ADD COLUMN IF NOT EXISTS uploaded_audio_url TEXT;

CREATE TABLE IF NOT EXISTS media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(160) NOT NULL,
  asset_type VARCHAR(30) NOT NULL,
  cloudinary_public_id TEXT,
  secure_url TEXT NOT NULL,
  licensed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider VARCHAR(40) NOT NULL,
  provider_event_id TEXT NOT NULL UNIQUE,
  event_type VARCHAR(80) NOT NULL,
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_status ON subscriptions(user_id, status);
CREATE INDEX IF NOT EXISTS idx_cards_user_created ON cards(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_animations_category ON animations(category, active);

UPDATE plans SET active = FALSE WHERE active = TRUE;
INSERT INTO plans (name, price_cents, interval, active)
SELECT 'Assinatura mensal', 500, 'month', TRUE
WHERE NOT EXISTS (SELECT 1 FROM plans WHERE name = 'Assinatura mensal');
UPDATE plans SET price_cents = 500, interval = 'month', active = TRUE
WHERE name = 'Assinatura mensal';
