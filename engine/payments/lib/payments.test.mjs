import { test } from 'node:test';
import { createHmac } from 'node:crypto';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, migrate } from './db.mjs';
import { createPayments, IdempotencyConflict, InvalidTransition, PaymentError, PROVIDER_ACCOUNT, SALES_ACCOUNT, signPayload } from './payments.mjs';

const SECRET = 'whsec_test_only_0123456789';
function setup() {
  const db = connect(join(mkdtempSync(join(tmpdir(), 'pay-')), 'app.db'));
  migrate(db);
  const clock = { t: 1_700_000_000_000 };
  const p = createPayments(db, { now: () => clock.t });
  const seen = [];
  for (const e of ['created', 'captured', 'refunded', 'failed']) p.events.on(e, () => seen.push(e));
  return { p, clock, seen };
}
const hook = (p, clock, id, type, data) => {
  const body = JSON.stringify({ id, type, data });
  return p.handleWebhook(body, signPayload(body, SECRET, Math.floor(clock.t / 1000)), SECRET);
};

test('idempotent create, conflicts and validation', () => {
  const { p, seen } = setup();
  const a = p.createPayment(150_000, 'ngn', 'order-1', { order: 1 });
  assert.equal(p.createPayment(150_000, 'NGN', 'order-1').id, a.id);
  assert.throws(() => p.createPayment(150_001, 'NGN', 'order-1'), IdempotencyConflict);
  for (const [amt, cur] of [[0, 'NGN'], [1.5, 'NGN'], [true, 'NGN'], [100, 'NAIRA']]) {
    assert.throws(() => p.createPayment(amt, cur, `k-${amt}-${cur}`), PaymentError);
  }
  assert.deepEqual(seen, ['created']);
});

test('state machine, partial refunds and a balanced journal', () => {
  const { p } = setup();
  const a = p.createPayment(10_000, 'USD', 'o-2');
  p.authorize(a.id, 'pi_123');
  p.capture(a.id);
  assert.equal(p.balance(PROVIDER_ACCOUNT, 'usd'), 10_000);
  assert.equal(p.balance(SALES_ACCOUNT, 'USD'), -10_000);
  p.refund(a.id, 4_000);
  p.refund(a.id, 6_000);
  assert.throws(() => p.refund(a.id, 1), /exceed/);
  assert.equal(p.balance(PROVIDER_ACCOUNT, 'USD'), 0);
  assert.ok(p.journalIsBalanced());
  assert.throws(() => p.capture(a.id), InvalidTransition);
  const b = p.createPayment(500, 'USD', 'o-3');
  assert.throws(() => p.refund(b.id, 100), InvalidTransition);
  p.fail(b.id);
  assert.throws(() => p.authorize(b.id), InvalidTransition);
});

test('webhooks verified, de-duplicated, applied; bad signatures and replays refused', () => {
  const { p, clock } = setup();
  const a = p.createPayment(2_500, 'NGN', 'o-4');
  assert.equal(hook(p, clock, 'evt_1', 'payment.captured', { idempotencyKey: 'o-4', providerRef: 'ch_9' }), 'applied');
  assert.equal(hook(p, clock, 'evt_1', 'payment.captured', { idempotencyKey: 'o-4' }), 'duplicate');
  assert.equal(p.get(a.id).provider_ref, 'ch_9');
  assert.equal(hook(p, clock, 'evt_2', 'payment.refunded', { idempotencyKey: 'o-4', amount: 500 }), 'applied');
  assert.equal(hook(p, clock, 'evt_3', 'payment.captured', { idempotencyKey: 'unknown' }), 'ignored');
  const body = JSON.stringify({ id: 'evt_9', type: 'payment.failed', data: { idempotencyKey: 'o-4' } });
  const good = signPayload(body, SECRET, Math.floor(clock.t / 1000));
  for (const h of [signPayload(body, 'wrong-secret-xxxxxxx', Math.floor(clock.t / 1000)), 'garbage', good.replace('v1=', 'v1=00')]) {
    assert.throws(() => p.handleWebhook(body, h, SECRET), { name: 'BadSignature' });
  }
  assert.throws(() => p.handleWebhook(body + ' ', good, SECRET), { name: 'BadSignature' });
  clock.t += 301_000;
  assert.throws(() => p.handleWebhook(body, good, SECRET), /window/);
});

test('a failed webhook can be redelivered after the state allows it', () => {
  const { p, clock } = setup();
  p.createPayment(100, 'NGN', 'o-6');
  assert.throws(() => hook(p, clock, 'evt_r', 'payment.refunded', { idempotencyKey: 'o-6', amount: 50 }), InvalidTransition);
  hook(p, clock, 'evt_c', 'payment.captured', { idempotencyKey: 'o-6' });
  assert.equal(hook(p, clock, 'evt_r', 'payment.refunded', { idempotencyKey: 'o-6', amount: 50 }), 'applied');
});

test('Paystack webhooks: SHA-512 body signature, event mapping, once-only processing', () => {
  const { p } = setup();
  const a = p.createPayment(500_000, 'NGN', 'wb-job-17');
  const key = 'sk_test_only_paystack_xxxxxxxx';
  const send = (obj, sig) => { const body = JSON.stringify(obj); return p.handleWebhook(body, sig ?? createHmac('sha512', key).update(body).digest('hex'), key, 300, { scheme: 'paystack' }); };
  const charge = { event: 'charge.success', data: { id: 302961, reference: 'wb-job-17', amount: 500_000 } };
  assert.equal(send(charge), 'applied');
  assert.equal(send(charge), 'duplicate');
  assert.equal(p.get(a.id).status, 'captured');
  assert.equal(p.get(a.id).provider_ref, '302961');
  assert.throws(() => send({ ...charge, data: { ...charge.data, id: 1 } }, 'f'.repeat(128)), { name: 'BadSignature' });
  assert.equal(send({ event: 'refund.processed', data: { id: 9, transaction_reference: 'wb-job-17', amount: 100_000 } }), 'applied');
  assert.equal(p.get(a.id).refunded, 100_000);
  assert.equal(send({ event: 'subscription.create', data: { id: 5, reference: 'wb-job-17' } }), 'ignored');
});
