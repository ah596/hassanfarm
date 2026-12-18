import test from 'node:test';
import assert from 'node:assert/strict';
import { collectionRefs } from '../src/services/firestore.js';
import { getDashboard } from '../src/controllers/dashboardController.js';
import { profitReport, salesReport, expenseReport, monthlyProfitReport } from '../src/controllers/reportController.js';
import { listSuppliers } from '../src/controllers/dairyController.js';
import { cropReports } from '../src/controllers/cropController.js';
import { getAnimal, animalSummary, listAnimals, getAnimalImage } from '../src/controllers/animalController.js';
import { getBootstrap } from '../src/controllers/bootstrapController.js';

function fixture(t, data) {
  const calls = [];
  for (const name of Object.keys(collectionRefs)) {
    const original = collectionRefs[name];
    t.after(() => { collectionRefs[name] = original; });
    const query = (filters = [], fields = null, limit = Infinity) => ({
      where: (field, operator, value) => {
        assert.equal(operator, '==');
        return query([...filters, [field, value]], fields, limit);
      },
      select: (...nextFields) => query(filters, nextFields, limit),
      limit: count => query(filters, fields, count),
      doc: id => ({ get: async () => {
        calls.push({ name, id });
        const record = (data[name] || []).find(item => item.id === id);
        return { exists: Boolean(record), id, data: () => record };
      } }),
      get: async () => {
        calls.push({ name, filters, fields });
        const rows = (data[name] || []).filter(row => filters.every(([key, value]) => row[key] === value)).slice(0, limit);
        return { docs: rows.map(row => ({ id: row.id, data: () => fields ? Object.fromEntries(fields.filter(field => field in row).map(field => [field, row[field]])) : { ...row } })) };
      }
    });
    collectionRefs[name] = () => query();
  }
  return calls;
}

const invoke = (handler, extra = {}) => new Promise((resolve, reject) => {
  handler({ user: { uid: 'owner' }, query: {}, params: {}, ...extra }, { json: resolve }, reject);
});

const farm = {
  animals: [{ id: 'a1', userId: 'owner', animalId: 'C-1', type: 'Cow', gender: 'Female', status: 'Sold', purchasePrice: 100, purchaseDate: '2026-01-01', image: 'x'.repeat(500000), breedingHistory: [{ notes: 'not needed in financial reports' }] }],
  expenses: [{ id: 'e1', userId: 'owner', animalId: 'C-1', category: 'Other', amount: 20, date: '2026-01-02', description: 'Feed bowl' }],
  sales: [{ id: 's1', userId: 'owner', animalId: 'C-1', salePrice: 200, saleDate: '2026-01-03', buyerName: 'Buyer' }]
};

test('startup returns all three module screens in nine parallel owner-scoped reads', async t => {
  const calls = fixture(t, {
    ...farm,
    cropSeasons: [{ id: 'crop', userId: 'owner', cropName: 'Rice' }, { id: 'foreign', userId: 'other', cropName: 'Wheat' }],
    milkSuppliers: [{ id: 'supplier', userId: 'owner', status: 'Active' }, { id: 'foreign', userId: 'other' }]
  });
  const result = await invoke(getBootstrap);
  assert.equal(result.dashboard?.summary.totalAnimals, 1);
  assert.equal(result.crops.seasons.length, 1);
  assert.equal(result.dairy.suppliers.length, 1);
  assert.equal(result.dashboard.summary.profitSummary.netProfit, 80);
  assert.equal(calls.length, 9);
  assert.ok(calls.every(call => call.filters.some(([key, value]) => key === 'userId' && value === 'owner')));
  assert.ok(Buffer.byteLength(JSON.stringify(result)) < 15000, 'Startup excludes animal photos and unused detail pages');
});

test('dashboard keeps totals but neither reads nor returns animal photos', async t => {
  const calls = fixture(t, farm);
  const result = await invoke(getDashboard);
  assert.equal(result.summary.totalAnimals, 1);
  assert.equal(result.summary.totalInvestment, 120);
  assert.equal(result.summary.totalSales, 200);
  assert.equal(result.summary.profitSummary.netProfit, 80);
  assert.equal(result.charts.monthlyProfit['2026-01'], 80);
  assert.ok(Buffer.byteLength(JSON.stringify(result)) < 4000, 'Dashboard must not return embedded photos');
  assert.ok(calls.find(call => call.name === 'animals').fields?.length, 'Project financial fields at the database');
  assert.ok(!calls.find(call => call.name === 'animals').fields.includes('image'));
  assert.equal(calls.length, 5);
});

test('financial reports preserve results without reading photos', async t => {
  const calls = fixture(t, farm);
  const profit = await invoke(profitReport);
  const sales = await invoke(salesReport);
  const expenses = await invoke(expenseReport);
  const monthly = await invoke(monthlyProfitReport);
  assert.equal(profit.rows[0].profitLoss, 80);
  assert.equal(sales.rows[0].buyerName, 'Buyer');
  assert.equal(sales.rows[0].profit, 80);
  assert.equal(expenses.rows[0].description, 'Feed bowl');
  assert.equal(monthly.rows[0].profit, 80);
  for (const call of calls.filter(call => call.name === 'animals')) {
    assert.ok(call.fields?.length && !call.fields.includes('image'), 'Report animal reads must be projected');
  }
});

test('dairy list uses three owner-scoped queries regardless of supplier count', async t => {
  const calls = fixture(t, {
    milkSuppliers: Array.from({ length: 8 }, (_, i) => ({ id: `m${i}`, userId: 'owner', status: 'Active', startDate: '2026-01-01' })),
    milkEntries: [{ id: 'milk', userId: 'owner', supplierId: 'm0', date: '2026-01-01', quantityKg: 5, amount: 500 }, { id: 'foreign', userId: 'other', supplierId: 'm0', date: '2026-01-01', amount: 99999 }],
    milkPayments: [{ id: 'payment', userId: 'owner', supplierId: 'm0', month: '2026-01', amountPaid: 100 }]
  });
  const result = await invoke(listSuppliers, { query: { month: '2026-01' } });
  assert.equal(result.suppliers.length, 8);
  assert.equal(result.suppliers[0].monthly.totalMilk, 5);
  assert.equal(result.suppliers[0].totalRemaining, 400);
  assert.equal(result.suppliers[0].monthly.payment.balance, 400);
  assert.equal(calls.length, 3, 'Avoid two extra queries per supplier');
  assert.ok(calls.every(call => call.filters.some(([field, value]) => field === 'userId' && value === 'owner')));
});

test('crop report uses three projected queries and preserves rented-land costs', async t => {
  const calls = fixture(t, {
    cropSeasons: Array.from({ length: 8 }, (_, i) => ({ id: `c${i}`, userId: 'owner', cropName: 'Rice', fieldName: 'Field', season: 'Kharif', status: 'Active', landOwnership: 'Rented / Theka', rentCost: 100 })),
    cropActivities: [{ id: 'activity', userId: 'owner', seasonId: 'c0', totalCost: 50, details: { image: 'x'.repeat(500000) } }, { id: 'foreign', userId: 'other', seasonId: 'c0', totalCost: 99999 }],
    cropSales: [{ id: 'sale', userId: 'owner', seasonId: 'c0', netSaleAmount: 200 }]
  });
  const result = await invoke(cropReports);
  assert.equal(result.rows.length, 8);
  assert.equal(result.rows[0].expenses, 150);
  assert.equal(result.rows[0].profit, 50);
  assert.equal(calls.length, 3, 'Avoid two extra queries per season');
  assert.ok(calls.find(call => call.name === 'cropActivities').fields?.length);
});

test('animal edit includes the same financial summary in its existing five reads', async t => {
  const calls = fixture(t, farm);
  const result = await invoke(getAnimal, { params: { id: 'a1' } });
  assert.equal(result.animal.image, farm.animals[0].image, 'Edit still needs the original photo');
  assert.equal(calls.length, 5);
  assert.ok(result.summary, 'Edit must not need a second summary request');
  const standalone = await invoke(animalSummary, { params: { id: 'a1' } });
  assert.deepEqual(result.summary, standalone);
  assert.equal(result.summary.totalInvestment, 120);
});

test('animal edit still rejects records belonging to another owner', async t => {
  const calls = fixture(t, { animals: [{ id: 'a1', userId: 'other' }] });
  await assert.rejects(invoke(getAnimal, { params: { id: 'a1' } }), /Not authorized/);
  assert.equal(calls.length, 1);
});

 test('animal lists project photos out while retaining pregnancy and selector fields', async t => {
  const calls = fixture(t, { ...farm, animals: farm.animals.map(row => ({ ...row, parentAnimalId: 'C-MOTHER', parentName: 'Mother' })) });
  const result = await invoke(listAnimals);
  assert.equal(result.animals[0].parentAnimalId, 'C-MOTHER');
  assert.equal(result.animals[0].animalId, 'C-1');
  assert.equal(result.animals[0].breedingHistory.length, 1);
  assert.equal(result.animals[0].image, undefined);
  assert.equal(result.animals[0].imagePath, '/animals/a1/image');
  assert.ok(JSON.stringify(result).length < 4000);
  assert.ok(!calls[0].fields.includes('image'));
});
 test('separate photo reads retain ownership protection', async t => {
  fixture(t, farm);
  assert.equal((await invoke(getAnimalImage, { params: { id: 'a1' } })).image, farm.animals[0].image);
  await assert.rejects(invoke(getAnimalImage, { user: { uid: 'other' }, params: { id: 'a1' } }), /Not authorized/);
});
