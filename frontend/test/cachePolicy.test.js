import test from 'node:test';
import assert from 'node:assert/strict';
import { mutationAffects } from '../src/lib/cachePolicy.js';
const key=url=>JSON.stringify(['owner',url,[],'json']);
test('module invalidation includes dependent totals and filtered URLs but preserves unrelated modules',()=>{
 assert.equal(mutationAffects('/animals/a',key('http://localhost:5000/api/reports/profit')),true);
 assert.equal(mutationAffects('/crops/c/activities',key('/api/crops/reports?year=2026')),true);
 assert.equal(mutationAffects('/dairy/suppliers/s/payments',key('/api/dairy/suppliers?month=2026-10')),true);
 assert.equal(mutationAffects('/animals/a',key('/api/crops')),false);
 assert.equal(mutationAffects('/crops/c',key('/api/dairy/suppliers')),false);
 assert.equal(mutationAffects('/dairy/suppliers',key('/api/bootstrap')),true);
});
