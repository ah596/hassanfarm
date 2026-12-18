import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDairyChange, newSupplierView, updateDairyDirectory } from '../src/lib/dairyChanges.js';
import { supplierSummary, accountSummary } from '../../shared/dairyLedger.mjs';

test('Confirmed edits/deletes match a fresh ledger calculation without another network request', () => {
  const supplier = { id: 's1', startDate: '2024-01-01' };
  let entries = [{ id: 'e0', date: '2024-01-01', amount: 100, quantityKg: 1 }, { id: 'e1', date: '2024-02-01', amount: 200, quantityKg: 2 }];
  let payments = [{ id: 'p0', month: '2024-01', amountPaid: 50 }, { id: 'p1', month: '2024-02', amountPaid: 100 }];
  const fresh = () => ({ supplier, monthly: supplierSummary(supplier, entries, '2024-02', payments), account: accountSummary(entries, payments) });
  let view = fresh();
  const previousPayment = payments[1];
  const payment = { ...previousPayment, amountPaid: 400 };
  view = applyDairyChange(view, { payment, previousPayment }); payments[1] = payment;
  assert.deepEqual(view, fresh());
  view = applyDairyChange(view, { payment });
  assert.deepEqual(view, fresh(), 'Retrying the same response does not count it twice');
  view = applyDairyChange(view, { previousPayment: payment }); payments.pop();
  assert.deepEqual(view, fresh());
  view = applyDairyChange(view, { previousEntry: entries[0] }); entries.shift();
  assert.deepEqual(view, fresh(), 'Older milk correction updates opening balance');
  view = applyDairyChange(view, { previousEntry: entries[0] }); entries.pop();
  assert.deepEqual(view, fresh());
});

test('Supplier create, edit and remove update the directory immediately', () => {
  const supplier = { id: 's1', name: 'Old', startDate: '2024-01-01' };
  let directory = updateDairyDirectory([], 's1', { supplier });
  assert.equal(directory.length, 1);
  directory = updateDairyDirectory(directory, 's1', { supplier: { ...supplier, name: 'New' } });
  assert.equal(directory[0].name, 'New');
  assert.equal(directory[0].account.balance, 0);
  assert.deepEqual(updateDairyDirectory(directory, 's1', { deleted: true }), []);
});
