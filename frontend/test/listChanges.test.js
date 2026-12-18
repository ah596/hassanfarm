import test from 'node:test';
import assert from 'node:assert/strict';
import { filterAnimals, insertByDate } from '../src/lib/listChanges.js';
test('local animal filters retain search, category and status together',()=>{
 const animals=[{id:'cow',type:'Cow',name:'Jersey',status:'Available',gender:'Female'},{id:'goat',type:'Goat',name:'Jersey goat',status:'Available',gender:'Male'},{id:'sold',type:'Cow',name:'Jersey',status:'Sold',gender:'Female'}];
 assert.deepEqual(filterAnimals(animals,{q:'JERSEY',type:'Cow',status:'Available',gender:'Female'}).map(a=>a.id),['cow']);
 assert.deepEqual(filterAnimals(animals,{q:'JERSEY',type:'',status:'Available',gender:'Female'}).map(a=>a.id),['cow']);
});
test('backdated confirmed finance entries keep date order and replace matching records',()=>{
 const rows=[{id:'new',date:'2026-10-02'},{id:'old',date:'2026-10-01'}];
 assert.deepEqual(insertByDate(rows,{id:'earlier',date:'2026-09-01'}).map(r=>r.id),['new','old','earlier']);
 assert.deepEqual(insertByDate(rows,{id:'old',date:'2026-11-01'}).map(r=>r.id),['old','new']);
});
