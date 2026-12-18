import test from 'node:test';
import assert from 'node:assert/strict';
import { createModuleStartup } from '../src/lib/moduleStartup.js';
test('background startup warms each entry independently and deduplicates observer/login', async () => {
 let release; const calls=[];
 const api={get:(url,options)=>{calls.push({url,options});return url==='/dairy/suppliers'?new Promise(resolve=>{release=resolve;}):Promise.resolve({data:{}});}};
 const startup=createModuleStartup(api,()=> 'owner');
 const pending=startup.start('owner');assert.equal(startup.start('owner'),pending);
 assert.deepEqual(calls.map(c=>c.url),['/dashboard','/crops','/dairy/suppliers']);
 assert.ok(calls.every(c=>c.options.showLoader===false && c.options.cache!==false));
 release({data:{}});await pending;
});
test('a failed module does not reject or cancel other module preparation', async () => {
 let calls=0;const api={get:url=>{calls++;return url==='/crops'?Promise.reject(Error('offline')):Promise.resolve({data:{}});}};
 const startup=createModuleStartup(api,()=> 'owner');
 await startup.start('owner');assert.equal(calls,3);
 await startup.start('owner');assert.equal(calls,6,'failed preparation can be retried');
});
test('account reset allows independent preparation without manually priming stale responses', async () => {
 let uid='owner',calls=0;const api={get:async()=>{calls++;return {data:{}};},prime:()=>assert.fail('normal scoped read cache must handle races')};
 const startup=createModuleStartup(api,()=>uid);await startup.start(uid);startup.reset();uid='other';await startup.start(uid);assert.equal(calls,6);
});
