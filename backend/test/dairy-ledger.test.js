import test from 'node:test';
import assert from 'node:assert/strict';
import { supplierSummary, accountSummary } from '../src/services/dairyLedger.js';
import { dairyToday, milkAmount } from '../../shared/dairy.mjs';

const supplier = { startDate: '2024-01-01' };
const entry = (date, amount, quantityKg = 1) => ({ date, amount, quantityKg });
const payment = (month, amountPaid) => ({ month, amountPaid });
const summary = (month, entries = [], payments = [], customSupplier = supplier, today = '2024-03-20') => supplierSummary(customSupplier, entries, month, payments, today);

test('Opening dues + milk - multiple payments = closing remaining, carried into next month', () => {
  const entries = [entry('2024-01-01', 1000), entry('2024-02-01', 500)];
  const payments = [payment('2024-01', 300), payment('2024-02', 400), payment('2024-02', 200)];
  const feb = summary('2024-02', entries, payments);
  assert.equal(feb.payment.openingBalance, 700);
  assert.equal(feb.payment.totalPayable, 1200);
  assert.equal(feb.payment.amountPaid, 600);
  assert.equal(feb.payment.remaining, 600);
  assert.equal(summary('2024-03', entries, payments).payment.openingBalance, 600);
  assert.equal(accountSummary(entries, payments).balance, 600);
});

test('Overpayment is advance and offsets later milk without disappearing or double counting', () => {
  const entries = [entry('2024-01-01', 100), entry('2024-02-01', 60), entry('2024-03-01', 70)];
  const payments = [payment('2024-01', 200)];
  const jan = summary('2024-01', entries, payments);
  assert.equal(jan.payment.advance, 100);
  assert.equal(jan.payment.remaining, 0);
  assert.equal(jan.payment.status, 'Advance');
  assert.equal(summary('2024-02', entries, payments).payment.advance, 40);
  assert.equal(summary('2024-03', entries, payments).payment.remaining, 30);
  assert.equal(accountSummary(entries, payments).balance, 30);
});

test('No activity is No dues, exact payment is Paid, and only unpaid milk is Unpaid', () => {
  assert.equal(summary('2024-02').payment.status, 'No dues');
  assert.equal(summary('2024-02', [entry('2024-02-01', 100)], [payment('2024-02', 100)]).payment.status, 'Paid');
  assert.equal(summary('2024-02', [entry('2024-02-01', 100)]).payment.status, 'Unpaid');
  assert.equal(summary('2024-02', [], [payment('2024-02', 100)]).payment.status, 'Advance');
});

test('Money sums do not leave floating-point residual dues', () => {
  const result = summary('2024-02', [entry('2024-02-01', 0.1), entry('2024-02-02', 0.2)], [payment('2024-02', 0.3)]);
  assert.equal(result.totalAmount, 0.3);
  assert.equal(result.payment.balance, 0);
  assert.equal(result.payment.status, 'Paid');
  assert.equal(milkAmount(1.005, 101), 101.51);
  assert.equal(milkAmount(Infinity, 100), 0);
  assert.equal(milkAmount(1e308, 100), 0);
});

test('Collection days count unique positive days; today stays Pending until received', () => {
  const result = summary('2024-03', [entry('2024-03-18', 100, 1), entry('2024-03-18', 200, 2), entry('2024-03-19', 0, 0)], [], { startDate: '2024-03-18' });
  assert.equal(result.receivedDays, 1);
  assert.equal(result.nagaDays, 1);
  assert.equal(result.averageMilk, 3);
  assert.equal(result.calendar.at(-1).status, 'Pending');
  assert.equal(summary('2024-04').calendar.length, 0);
});

test('Inactive suppliers stop accumulating Naga days from their inactive date', () => {
  const result = summary('2024-03', [], [], {
    startDate: '2024-03-01', status: 'Inactive', inactiveFrom: '2024-03-10'
  });
  assert.equal(result.calendar.at(-1).date, '2024-03-09');
  assert.equal(result.nagaDays, 9);
});

test('Pakistan midnight selects the correct day and month even on a UTC server', () => {
  assert.equal(dairyToday(new Date('2024-02-29T19:01:00Z')), '2024-03-01');
  assert.equal(dairyToday(new Date('2024-02-29T18:59:00Z')), '2024-02-29');
});

test('Future months do not alter an earlier statement and late payment allocation is explicit', () => {
  const result = summary('2024-02', [entry('2024-02-01', 500), entry('2024-03-01', 999)], [
    { month: '2024-02', amountPaid: 200, paymentDate: '2024-03-10' }, payment('2024-03', 999)
  ]);
  assert.equal(result.totalAmount, 500);
  assert.equal(result.payment.amountPaid, 200);
  assert.equal(result.payment.remaining, 300);
});

test('All months totals end at the selected month and include earlier payments', () => {
  const result = summary('2024-02', [entry('2024-01-02', 100, 2), entry('2024-02-05', 50, 1), entry('2024-03-01', 400, 8)], [
    payment('2024-01', 120), payment('2024-02', 20), payment('2024-03', 60)
  ]);
  assert.deepEqual(result.totalsThroughMonth, { totalMilk: 3, totalAmount: 150, amountPaid: 140 });
  assert.equal(result.payment.balance, 10);
});
