import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDairyCalendar } from '../src/lib/dairyCalendar.js';

test('Dairy calendar aligns a complete month from Monday', () => {
  const result = buildDairyCalendar('2026-12', [], '2026-12-18');

  assert.deepEqual(result.weekdays, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  assert.equal(result.cells[0], null);
  assert.equal(result.cells[1].date, '2026-12-01');
  assert.equal(result.cells.at(-1).date, '2026-12-31');
  assert.equal(result.cells.filter(Boolean).length, 31);
});

test('Dairy calendar preserves ledger statuses and marks unsaved future dates', () => {
  const received = { id: 'e1', date: '2026-12-17', status: 'Received', quantityKg: 8 };
  const pending = { date: '2026-12-18', status: 'Pending' };
  const result = buildDairyCalendar('2026-12', [received, pending], '2026-12-18');
  const byDate = date => result.cells.find(cell => cell?.date === date);

  assert.equal(byDate('2026-12-17').row, received);
  assert.equal(byDate('2026-12-17').status, 'Received');
  assert.equal(byDate('2026-12-18').status, 'Pending');
  assert.equal(byDate('2026-12-19').status, null);
  assert.equal(byDate('2026-12-19').isFuture, true);
});
