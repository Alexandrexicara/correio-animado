import crypto from 'node:crypto';

export function verifyWebhookSignature(req, secret) {
  const signature = req.headers?.['x-signature'];
  const requestId = req.headers?.['x-request-id'];
  const rawId = req.query?.['data.id'] ?? req.body?.data?.id;
  const dataId = String(rawId ?? '').toLowerCase();
  if (!secret || !signature || !requestId || !dataId) return false;

  const parts = Object.create(null);
  for (const part of String(signature).split(',')) {
    const separator = part.indexOf('=');
    if (separator < 1) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (key === 'ts' || key === 'v1') parts[key] = value;
  }
  if (!/^\d+$/.test(parts.ts || '') || !/^[a-f0-9]{64}$/i.test(parts.v1 || '')) return false;

  const manifest = `id:${dataId};request-id:${requestId};ts:${parts.ts};`;
  const expected = crypto.createHmac('sha256', secret).update(manifest).digest();
  const received = Buffer.from(parts.v1, 'hex');
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}
