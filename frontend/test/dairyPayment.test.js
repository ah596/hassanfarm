import test from 'node:test';
import assert from 'node:assert/strict';
import { createPaymentAttempt } from '../src/lib/dairyPayment.js';

test('An uncertain payment reuses its request ID after retry and reload; a successful next payment is distinct', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  let next = 0;
  const factory = () => createPaymentAttempt(storage, 'owner:supplier', () => `request-${++next}`);
  const payload = { month: '2024-02', amountPaid: '100', paymentDate: '2024-03-01' };
  const first = factory();
  const firstId = first.body(payload).requestId;
  assert.equal(first.body({ ...payload, amountPaid: 100 }).requestId, firstId);
  const reloaded = factory();
  assert.equal(reloaded.body(payload).requestId, firstId);
  reloaded.complete();
  assert.notEqual(reloaded.body(payload).requestId, firstId);
  assert.notEqual(reloaded.body({ ...payload, amountPaid: 200 }).requestId, firstId);
});

test('Payment retries keep the selected type associated with the request ID', () => {
  let next = 0;
  const attempt = createPaymentAttempt({}, 'owner:supplier', () => `request-${++next}`);
  const payload = { month: '2024-02', amountPaid: 100, paymentDate: '2024-03-01' };
  const payable = attempt.body({ ...payload, paymentType: 'payable' });
  assert.equal(attempt.body({ ...payload, paymentType: 'payable' }).requestId, payable.requestId);
  assert.notEqual(attempt.body({ ...payload, paymentType: 'advance' }).requestId, payable.requestId);
});
