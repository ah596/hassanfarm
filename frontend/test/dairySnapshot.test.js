import test from 'node:test';
import assert from 'node:assert/strict';
import { dairySnapshot } from '../src/lib/dairySnapshot.js';

test('Dairy detail preserves the server ledger and keeps the all-time account separate', () => {
  const supplier = { id: 's1', name: 'Supplier', account: { balance: 1000 }, monthly: { month: '2026-10', calendar: [], payment: { totalPayable: 500, amountPaid: 100, balance: 400, openingBalance: 0 } } };
  const api = { peek: url => url === '/dairy/suppliers' ? { suppliers: [supplier] } : undefined };
  const result = dairySnapshot(api, 's1', '2026-10');
  assert.equal(result.supplier.name, 'Supplier');
  assert.equal(result.monthly.payment.balance, 400);
  assert.equal(result.account.balance, 1000);
  assert.equal(supplier.monthly.payment.balance, 400);
  assert.equal(dairySnapshot(api, 's1', '2026-09'), null);
  assert.equal(dairySnapshot(api, 'another', '2026-10'), null);
});

test('A cached supplier detail takes priority over the directory snapshot', () => {
  const detail = { supplier: { id: 's1' }, monthly: { totalMilk: 99 } };
  const api = { peek: url => url.endsWith('?month=2026-10') ? detail : undefined };
  assert.equal(dairySnapshot(api, 's1', '2026-10'), detail);
});
