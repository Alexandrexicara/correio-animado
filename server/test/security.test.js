import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyWebhookSignature } from '../src/security/mercadopago.js';

const secret = 'test-webhook-secret';
function requestFor({ id = '123456', requestId = 'req-abc', timestamp = '1730000000', key = secret } = {}) {
  const manifest = `id:${id};request-id:${requestId};ts:${timestamp};`;
  const digest = crypto.createHmac('sha256', key).update(manifest).digest('hex');
  return {
    query: { 'data.id': id },
    body: {},
    headers: { 'x-request-id': requestId, 'x-signature': `ts=${timestamp},v1=${digest}` }
  };
}

test('accepts a valid Mercado Pago webhook signature', () => {
  assert.equal(verifyWebhookSignature(requestFor(), secret), true);
});

test('rejects a signature created with another secret', () => {
  assert.equal(verifyWebhookSignature(requestFor({ key: 'wrong-secret' }), secret), false);
});

test('rejects a changed resource id', () => {
  const req = requestFor();
  req.query['data.id'] = '999';
  assert.equal(verifyWebhookSignature(req, secret), false);
});

test('rejects missing signature headers and malformed digests', () => {
  assert.equal(verifyWebhookSignature({ headers: {}, query: {}, body: {} }, secret), false);
  const req = requestFor();
  req.headers['x-signature'] = 'ts=abc,v1=not-a-digest';
  assert.equal(verifyWebhookSignature(req, secret), false);
});
