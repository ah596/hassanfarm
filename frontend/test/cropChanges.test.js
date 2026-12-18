import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCropDashboard, applyCropChange } from '../../shared/cropDashboard.mjs';
test('confirmed crop edits update costs, harvest totals and timeline without another read', () => {
 const season = {totalArea: 8, areaUnit:'Kanal', landOwnership:'Rented / Theka', rentCost:100};
 let view=buildCropDashboard(season, [{id:'a',type:'Fertilizer',totalCost:200,details:{bags:2}}],[],[]);
 assert.equal(view.summary.totalInvestment,300);
 view=applyCropChange(view,'activities',{id:'a',type:'Fertilizer',totalCost:250,details:{bags:3}});
 assert.equal(view.activities.length,1); assert.equal(view.summary.totalInvestment,350);assert.equal(view.summary.fertilizer.totalBags,3);
 view=applyCropChange(view,'yields',{id:'y',totalProduction:20,unit:'Maund'});
 view=applyCropChange(view,'sales',{id:'s',netSaleAmount:500,quantitySold:10,unit:'Maund'});
 assert.equal(view.summary.netProfit,150);assert.equal(view.summary.harvestTotals.Maund,20);assert.equal(view.timeline.length,3);
 view=applyCropChange(view,'activities',null,'a');
 assert.equal(view.summary.totalInvestment,100);assert.equal(view.summary.fertilizer.applications,0);
});
