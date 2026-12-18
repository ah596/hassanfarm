import test from 'node:test';
import assert from 'node:assert/strict';
import { collectionRefs } from '../src/services/firestore.js';
import { updateAnimal } from '../src/controllers/animalController.js';
import { updateActivity, updateSeason, updateYield, updateSale } from '../src/controllers/cropController.js';
import { updateExpense } from '../src/controllers/expenseController.js';
import { updateFeed } from '../src/controllers/feedController.js';
import { updateMedicine } from '../src/controllers/medicineController.js';
import { updateSale as updateAnimalSale } from '../src/controllers/saleController.js';
const cases=[
 ['animals',updateAnimal,{name:'Updated'},'animal'],
 ['expenses',updateExpense,{amount:125},'expense'],
 ['feed',updateFeed,{notes:'Updated'},'feed'],
 ['medicine',updateMedicine,{cost:125},'medicine'],
 ['sales',updateAnimalSale,{salePrice:125},'sale'],
 ['cropSeasons',updateSeason,{totalArea:12},'season'],
 ['cropActivities',updateActivity,{type:'Fertilizer',details:{applicationNumber:'1st',bags:2,pricePerBag:50,labourCost:20}},'activity'],
 ['cropYields',updateYield,{harvestNumber:'1st',totalProduction:12,unit:'Maund'},'yield'],
 ['cropSales',updateSale,{saleDate:'2026-10-01',buyerName:'Test',quantitySold:100,unit:'Kg',ratePerUnit:10,applyKaat:true,kaatDeductionKg:1,kaatPerKg:50},'sale']
];
for(const [name,handler,body,key] of cases) test(`${name} update returns saved values after one owned read and one write`,async t=>{
 const original=collectionRefs[name];t.after(()=>{collectionRefs[name]=original;});
 let stored={id:'record',userId:'owner',seasonId:'season',animalId:'C-001',status:'Available',createdAt:'original'};const calls=[];
 const ref={id:'record',get:async()=>{calls.push('read');const snapshot={...stored};return{id:'record',exists:true,data:()=>snapshot,ref};},set:async update=>{calls.push('write');stored={...stored,...update};}};
 collectionRefs[name]=()=>({doc:()=>ref});
 const invoke=uid=>new Promise((resolve,reject)=>handler({user:{uid},params:{id:'record',recordId:'record',seasonId:'season'},body},{json:resolve},reject));
 const result=await invoke('owner');assert.deepEqual(calls,['read','write']);
 assert.deepEqual(result[key],stored);assert.equal(result[key].createdAt,'original');
 if(name==='cropActivities')assert.equal(result.activity.totalCost,120);
 if(name==='cropSales')assert.equal(result.sale.netSaleAmount,980);
 await assert.rejects(invoke('other'));assert.deepEqual(calls,['read','write','read']);
});

test('activity response preserves nested stored detail fields without a post-write read', async t => {
 const original=collectionRefs.cropActivities;t.after(()=>collectionRefs.cropActivities=original);
 const stored={userId:'owner',seasonId:'season',type:'Other Expense',details:{vendor:{name:'Original',phone:'123'},receiptImage:'receipt'}};
 const ref={id:'record',get:async()=>({id:'record',exists:true,data:()=>stored,ref}),set:async()=>{}};
 collectionRefs.cropActivities=()=>({doc:()=>ref});
 const result=await new Promise((resolve,reject)=>updateActivity({user:{uid:'owner'},params:{seasonId:'season',recordId:'record'},body:{type:'Other Expense',totalCost:10,details:{vendor:{name:'Updated'}}}},{json:resolve},reject));
 assert.deepEqual(result.activity.details,{vendor:{name:'Updated',phone:'123'},receiptImage:'receipt'});
});
test('animal edit response retains computed pregnancy days used by the unchanged profile UI', async t => {
 const original=collectionRefs.animals;t.after(()=>collectionRefs.animals=original);
 const stored={userId:'owner',animalId:'C-1',breedingHistory:[{id:'b',expectedBirthDate:'2099-01-01'}]};
 const ref={id:'record',get:async()=>({id:'record',exists:true,data:()=>stored,ref}),set:async()=>{}};
 collectionRefs.animals=()=>({doc:()=>ref});
 const result=await new Promise((resolve,reject)=>updateAnimal({user:{uid:'owner'},params:{id:'record'},body:{name:'Updated'}},{json:resolve},reject));
 assert.ok(result.animal.breedingHistory[0].remainingDays>0);
});
