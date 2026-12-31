import test from 'node:test';
import assert from 'node:assert/strict';
import { collectionRefs } from '../src/services/firestore.js';
import { createSupplier, getSupplier, saveEntry, listSuppliers, savePayment, deleteEntry, updateSupplier, deleteSupplier, updatePayment, deletePayment } from '../src/controllers/dairyController.js';
import { milkEntrySchema, milkPaymentSchema } from '../src/utils/validators.js';

const invoke = (handler, extra = {}) => new Promise((resolve, reject) => {
  const res = { json: resolve, status: () => res };
  handler({ user: { uid: 'owner' }, params: { supplierId: 's1' }, query: { month: '2024-02' }, ...extra }, res, reject);
});

function fixture(t, { entries = [], payments = [], supplier = {}, onRead = () => {} } = {}) {
  const records = {
    milkSuppliers: [{ id: 's1', userId: 'owner', startDate: '2024-02-01', ratePerKg: 200, ...supplier }],
    milkEntries: entries,
    milkPayments: payments
  };
  const writes = [];
  for (const name of Object.keys(records)) {
    const original = collectionRefs[name];
    t.after(() => { collectionRefs[name] = original; });
    const doc = row => ({ id: row?.id, exists: Boolean(row), data: () => row, ref: { delete: async () => { records[name] = records[name].filter(item => item.id !== row.id); } } });
    const query = (filters = []) => ({
      where: (field, op, value) => { assert.equal(op, '=='); return query([...filters, [field, value]]); },
      get: async () => {
        await onRead(name);
        return { docs: records[name].filter(row => filters.every(([field, value]) => row[field] === value)).map(doc) };
      },
      doc: (id = 'new') => ({
        id, get: async () => { await onRead(name); return doc(records[name].find(row => row.id === id)); },
        set: async value => { writes.push({ id, ...value }); const index = records[name].findIndex(row => row.id === id); if (index < 0) records[name].push({ id, ...value }); else records[name][index] = { ...records[name][index], ...value }; },
        create: async value => { if (records[name].some(row => row.id === id)) throw Object.assign(new Error('Already exists'), { code: 6 }); records[name].push({ id, ...value }); writes.push({ id, ...value }); }
      })
    });
    collectionRefs[name] = () => query();
  }
  writes.records = records;
  return writes;
}

test('Dairy calendar keeps leap-month boundaries and received dates in Pakistan timezone', async t => {
  const original = process.env.TZ;
  process.env.TZ = 'Asia/Karachi';
  t.after(() => { if (original === undefined) delete process.env.TZ; else process.env.TZ = original; });
  fixture(t, { entries: [{ id: 'e1', userId: 'owner', supplierId: 's1', date: '2024-02-29', quantityKg: 5, amount: 500 }] });
  const { monthly } = await invoke(getSupplier);
  assert.equal(monthly.endDate, '2024-02-29');
  assert.equal(monthly.calendar[0].date, '2024-02-01');
  assert.equal(monthly.calendar.at(-1).status, 'Received');
  assert.equal(monthly.totalMilk, 5);
  assert.equal(monthly.nagaDays, 28);
});

test('Supplier detail runs independent owner-scoped reads together', async t => {
  let releaseEntries;
  const entriesReady = new Promise(resolve => { releaseEntries = resolve; });
  const started = [];
  fixture(t, { onRead: async name => { started.push(name); if (name === 'milkEntries' || name === 'milkSuppliers') await entriesReady; } });
  const result = invoke(getSupplier);
  await new Promise(resolve => setImmediate(resolve));
  const bothStarted = started.includes('milkEntries') && started.includes('milkPayments');
  releaseEntries();
  await result;
  assert.ok(bothStarted, 'Milk and payment reads must not wait for the supplier lookup or each other');
});

test('Editing an older milk entry preserves its recorded rate', async t => {
  const writes = fixture(t, { entries: [{ id: 'e1', userId: 'owner', supplierId: 's1', date: '2024-02-29', quantityKg: 5, ratePerKg: 100, amount: 500 }] });
  const { entry } = await invoke(saveEntry, { body: { date: '2024-02-29', quantityKg: 6 } });
  assert.equal(entry.ratePerKg, 100);
  assert.equal(entry.amount, 600);
  assert.equal(writes[0].id, 'e1');
});

test('Invalid months and impossible milk dates are rejected', async t => {
  fixture(t);
  await assert.rejects(invoke(getSupplier, { query: { month: '2024-13' } }), error => error.statusCode === 400);
  assert.equal(milkEntrySchema.safeParse({ date: '2024-02-30', quantityKg: 5 }).success, false);
  assert.equal(milkPaymentSchema.safeParse({ month: '2024-13', amountPaid: 10 }).success, false);
});

test('Supplier details reject access to another owner', async t => {
  fixture(t);
  await assert.rejects(invoke(getSupplier, { user: { uid: 'other' } }), error => error.statusCode === 404);
});


test('Zero milk is Naga rather than a received collection day', async t => {
  fixture(t, { entries: [{ id: 'zero', userId: 'owner', supplierId: 's1', date: '2024-02-01', quantityKg: 0, ratePerKg: 100, amount: 0 }] });
  const { monthly } = await invoke(getSupplier);
  assert.equal(monthly.receivedDays, 0);
  assert.equal(monthly.averageMilk, 0);
  assert.equal(monthly.nagaDays, 29);
  assert.equal(monthly.calendar[0].status, 'Naga');
});

test('New backdated collection uses the rate effective on its collection date', async t => {
  fixture(t, { supplier: { rateHistory: [{ rate: 100, effectiveDate: '2024-02-01' }, { rate: 200, effectiveDate: '2024-03-01' }] } });
  const { entry } = await invoke(saveEntry, { body: { date: '2024-02-29', quantityKg: 2 } });
  assert.equal(entry.ratePerKg, 100);
  assert.equal(entry.amount, 200);
});

test('Milk amount is rounded once to rupee cents', async t => {
  fixture(t);
  const { entry } = await invoke(saveEntry, { body: { date: '2024-02-29', quantityKg: 1.005, ratePerKg: 101 } });
  assert.equal(entry.amount, 101.51);
});

test('Empty, non-finite and zero-payment inputs cannot create financial records', () => {
  for (const quantityKg of ['', null, Infinity, -1]) {
    assert.equal(milkEntrySchema.safeParse({ date: '2024-02-29', quantityKg }).success, false);
  }
  for (const amountPaid of ['', null, 0, -1, Infinity]) {
    assert.equal(milkPaymentSchema.safeParse({ month: '2024-02', amountPaid }).success, false);
  }
});

test('Naga days do not start before supplier registration when start date is absent', async t => {
  fixture(t, { supplier: { startDate: '', createdAt: '2024-02-20T06:00:00.000Z' } });
  const { monthly } = await invoke(getSupplier);
  assert.equal(monthly.startDate, '2024-02-20');
  assert.equal(monthly.nagaDays, 10);
});


test('Simultaneous saves and a later edit keep one daily collection and one amount', async t => {
  const writes = fixture(t);
  const request = { body: { date: '2024-02-29', quantityKg: 2, ratePerKg: 100, notes: 'Retain this note' } };
  const [first, second] = await Promise.all([invoke(saveEntry, request), invoke(saveEntry, request)]);
  assert.equal(first.entry.id, second.entry.id);
  assert.equal(writes.records.milkEntries.length, 1);
  await invoke(saveEntry, { body: { date: '2024-02-29', quantityKg: 3 } });
  const result = await invoke(getSupplier);
  assert.equal(result.monthly.totalAmount, 300);
  assert.equal(result.entries[0].notes, 'Retain this note');
  await invoke(deleteEntry, { params: { supplierId: 's1', entryId: first.entry.id } });
  assert.equal((await invoke(getSupplier)).monthly.totalAmount, 0);
  assert.ok(writes.records.milkEntries[0].deletedAt, 'The original financial record must remain for audit');
  assert.equal(writes.records.milkEntries[0].deletedBy, 'owner');
});

test('Retried payment counts once, while a distinct partial payment also counts', async t => {
  const writes = fixture(t, { entries: [{ id: 'e1', userId: 'owner', supplierId: 's1', date: '2024-02-29', quantityKg: 5, ratePerKg: 100, amount: 500 }] });
  const body = { month: '2024-02', amountPaid: 100, paymentDate: '2024-03-01', requestId: 'payment-request-0001', paymentType: 'payable' };
  await Promise.all([invoke(savePayment, { body }), invoke(savePayment, { body })]);
  await invoke(savePayment, { body: { ...body, amountPaid: 50, requestId: 'payment-request-0002' } });
  assert.equal(writes.records.milkPayments.length, 2);
  const { monthly } = await invoke(getSupplier);
  assert.equal(monthly.payment.amountPaid, 150);
  assert.ok(monthly.payments.every(row => row.paymentType === 'payable'));
  await assert.rejects(invoke(savePayment, { body: { ...body, paymentType: 'advance' } }), error => error.statusCode === 409);
  assert.equal(monthly.payment.remaining, 350);
  assert.equal(monthly.payment.status, 'Partial');
  await assert.rejects(invoke(savePayment, { body: { ...body, amountPaid: 200 } }), error => error.statusCode === 409);
});

test('Future collection, future payment and duplicate new-entry submissions are rejected', async t => {
  fixture(t, { entries: [{ id: 'e1', userId: 'owner', supplierId: 's1', date: '2024-02-29', quantityKg: 5, amount: 500 }] });
  await assert.rejects(invoke(saveEntry, { body: { date: '2999-01-01', quantityKg: 2 } }), error => error.statusCode === 400);
  await assert.rejects(invoke(saveEntry, { body: { date: '2024-02-29', quantityKg: 2, createOnly: true } }), error => error.statusCode === 409);
  await assert.rejects(invoke(saveEntry, { body: { date: '2024-01-01', quantityKg: 2 } }), error => error.statusCode === 400);
  await assert.rejects(invoke(savePayment, { body: { month: '2024-02', amountPaid: 10, paymentDate: '2999-01-01' } }), error => error.statusCode === 400);
});

test('List and detail use the same monthly ledger, distinct from the all-time account', async t => {
  fixture(t, { entries: [{ id: 'e1', userId: 'owner', supplierId: 's1', date: '2024-02-29', quantityKg: 5, amount: 500 }, { id: 'e2', userId: 'owner', supplierId: 's1', date: '2024-03-01', quantityKg: 5, amount: 600 }] });
  const list = await invoke(listSuppliers);
  const detail = await invoke(getSupplier);
  assert.deepEqual(list.suppliers[0].monthly, detail.monthly);
  assert.deepEqual(list.suppliers[0].account, detail.account);
  assert.equal(detail.monthly.payment.balance, 500);
  assert.equal(detail.account.balance, 1100);
});

test('A supplier rate change retains the original rate for older collections', async t => {
  fixture(t);
  await invoke(updateSupplier, { body: { ratePerKg: 300 } });
  const { entry } = await invoke(saveEntry, { body: { date: '2024-02-29', quantityKg: 1 } });
  assert.equal(entry.ratePerKg, 200);
});

test('Inactive suppliers reject milk collection but still allow balance payments', async t => {
  fixture(t, { supplier: { status: 'Inactive', inactiveFrom: '2024-02-20' } });
  await assert.rejects(
    invoke(saveEntry, { body: { date: '2024-02-19', quantityKg: 1 } }),
    error => error.statusCode === 409
  );
  const { payment } = await invoke(savePayment, { body: { month: '2024-02', amountPaid: 10, paymentDate: '2024-02-20' } });
  assert.equal(payment.amountPaid, 10);
});

test('Legacy inactive suppliers receive a persistent cutoff on their first directory load', async t => {
  const writes = fixture(t, { supplier: { status: 'Inactive', inactiveFrom: undefined } });
  const result = await invoke(listSuppliers);
  assert.match(result.suppliers[0].inactiveFrom, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(writes.records.milkSuppliers[0].inactiveFrom, result.suppliers[0].inactiveFrom);
});

test('Deleting a supplier with an unsettled balance is rejected', async t => {
  fixture(t, { entries: [{ id: 'e1', userId: 'owner', supplierId: 's1', date: '2024-02-01', quantityKg: 1, amount: 200 }] });
  await assert.rejects(invoke(deleteSupplier), error => error.statusCode === 409);
  assert.equal((await invoke(listSuppliers)).suppliers.length, 1);
});

test('Active suppliers require a positive rate before milk can be collected', async t => {
  fixture(t, { supplier: { ratePerKg: 0 } });
  await assert.rejects(
    invoke(saveEntry, { body: { date: '2024-02-29', quantityKg: 1 } }),
    error => error.statusCode === 400
  );
});

test('Active supplier setup rejects a zero milk rate while inactive setup may keep it', async t => {
  fixture(t);
  await assert.rejects(
    invoke(createSupplier, { body: { name: 'New supplier', ratePerKg: 0, status: 'Active' } }),
    error => error.statusCode === 400
  );
  await assert.rejects(invoke(updateSupplier, { body: { ratePerKg: 0 } }), error => error.statusCode === 400);
  const inactive = await invoke(updateSupplier, { body: { status: 'Inactive', ratePerKg: 0 } });
  assert.equal(inactive.supplier.ratePerKg, 0);
});

test('Status changes record an inactive cutoff and clear it on reactivation', async t => {
  const writes = fixture(t, { supplier: { status: 'Active', rateHistory: [{ rate: 200, effectiveDate: '2024-02-01' }] } });
  const inactive = await invoke(updateSupplier, { body: { status: 'Inactive' } });
  assert.ok(inactive.supplier.inactiveFrom);
  const active = await invoke(updateSupplier, { body: { status: 'Active' } });
  assert.equal(active.supplier.inactiveFrom, null);
  assert.ok(writes.length >= 2);
});

test('Multiple rate changes on one day replace the same rate-history point', async t => {
  fixture(t, { supplier: { status: 'Active', rateHistory: [{ rate: 200, effectiveDate: '2024-02-01' }] } });
  await invoke(updateSupplier, { body: { ratePerKg: 250 } });
  const changed = await invoke(updateSupplier, { body: { ratePerKg: 300 } });
  assert.equal(changed.supplier.rateHistory.filter(item => item.effectiveDate === changed.supplier.rateHistory.at(-1).effectiveDate).length, 1);
  assert.equal(changed.supplier.rateHistory.at(-1).rate, 300);
});

test('Supplier start date cannot move after an existing milk record', async t => {
  fixture(t, { entries: [{ id: 'e1', userId: 'owner', supplierId: 's1', date: '2024-02-05', quantityKg: 1, amount: 200 }] });
  await assert.rejects(invoke(updateSupplier, { body: { startDate: '2024-02-10' } }), error => error.statusCode === 409);
});


test('Deleting a supplier hides its records and rejects later reads and writes', async t => {
  const writes = fixture(t);
  await invoke(deleteSupplier);
  assert.equal((await invoke(listSuppliers)).suppliers.length, 0);
  await assert.rejects(invoke(getSupplier), error => error.statusCode === 404);
  await assert.rejects(invoke(savePayment, { body: { month: '2024-02', amountPaid: 10 } }), error => error.statusCode === 404);
  assert.ok(writes.records.milkSuppliers[0].deletedAt);
});

test('Editing and deleting a payment recalculates the balance and preserves its original create time', async t => {
  fixture(t, { entries: [{ id: 'e1', userId: 'owner', supplierId: 's1', date: '2024-02-01', quantityKg: 5, amount: 500 }], payments: [{ id: 'p1', supplierId: 's1', userId: 'owner', month: '2024-02', amountPaid: 100, paymentDate: '2024-02-01', createdAt: '2024-02-01T12:00:00Z' }] });
  const params = { supplierId: 's1', paymentId: 'p1' };
  const changed = await invoke(updatePayment, { params, body: { amountPaid: 300, paymentDate: '2024-02-02' } });
  assert.equal(changed.payment.createdAt, '2024-02-01T12:00:00Z');
  assert.equal(changed.previousPayment.amountPaid, 100);
  assert.equal((await invoke(getSupplier)).monthly.payment.balance, 200);
  await invoke(deletePayment, { params });
  assert.equal((await invoke(getSupplier)).monthly.payment.balance, 500);
  assert.equal((await invoke(getSupplier)).monthly.payments.length, 0);
});

test('Supplier/payment mutations cannot alter another owner or supplier', async t => {
  const writes = fixture(t, { payments: [{ id: 'p1', supplierId: 's2', userId: 'owner', amountPaid: 100, month: '2024-02' }] });
  await assert.rejects(invoke(deleteSupplier, { user: { uid: 'other' } }), error => error.statusCode === 404);
  await assert.rejects(invoke(updatePayment, { params: { supplierId: 's1', paymentId: 'p1' }, body: { amountPaid: 200 } }), error => error.statusCode === 404);
  await assert.rejects(invoke(deletePayment, { params: { supplierId: 's1', paymentId: 'p1' } }), error => error.statusCode === 404);
  assert.equal(writes.length, 0);
});


test('A deleted payment stays deleted when its original create request is retried', async t => {
  fixture(t);
  const body = { month: '2024-02', amountPaid: 100, paymentDate: '2024-02-01', requestId: 'reserved-request-0001' };
  const { payment } = await invoke(savePayment, { body });
  const params = { supplierId: 's1', paymentId: payment.id };
  await invoke(deletePayment, { params });
  await invoke(deletePayment, { params });
  await assert.rejects(invoke(savePayment, { body }), error => error.statusCode === 409);
  assert.equal((await invoke(getSupplier)).monthly.payment.amountPaid, 0);
});
