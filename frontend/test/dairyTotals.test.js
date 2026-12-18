import test from 'node:test';
import assert from 'node:assert/strict';
import { dairyTotals } from '../src/lib/dairyTotals.js';

test('An advance with one supplier never cancels money owed to another, including inactive suppliers', () => {
  const result = dairyTotals([
    { status: 'Active', monthly: { totalMilk: 1.1, totalAmount: 100 }, account: { balance: 100 } },
    { status: 'Inactive', monthly: { totalMilk: 0.2, totalAmount: 20 }, account: { balance: 50 } },
    { status: 'Active', monthly: { totalMilk: 1, totalAmount: 100 }, account: { balance: -70 } }
  ]);
  assert.deepEqual(result, { totalMilk: 2.3, totalAmount: 220, remaining: 150, advance: 70 });
});
