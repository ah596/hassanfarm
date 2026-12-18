import test from 'node:test';
import assert from 'node:assert/strict';
import { createReadCache } from '../src/lib/readCache.js';

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

test('startup can seed a screen and expose its snapshot without a network request', async () => {
  let time = 0;
  const cache = createReadCache({ now: () => time, maxAgeMs: 30 });
  cache.setScope('owner');
  cache.prime('/dashboard', { data: 'ready' });
  assert.equal(cache.peek('/dashboard')?.data, 'ready');
  assert.equal((await cache.read('/dashboard', () => { throw Error('Already prepared'); })).data, 'ready');
  time = 31;
  assert.equal(cache.peek('/dashboard')?.data, 'ready', 'Expired snapshot may render while fresh data loads');
  const pending = deferred();
  const refresh = cache.read('/dashboard', () => pending.promise);
  assert.equal(cache.peek('/dashboard')?.data, 'ready');
  pending.resolve({ data: 'updated' });
  await refresh;
  assert.equal(cache.peek('/dashboard').data, 'updated');
  cache.beginMutation()();
  assert.equal(cache.peek('/dashboard').data, 'updated', 'A save retains visible data while expiring the response');
  assert.equal((await cache.read('/dashboard', async () => ({ data: 'after mutation' }))).data, 'after mutation');
});

test('concurrent reads share one request and recent reads need no network', async () => {
  const cache = createReadCache();
  const pending = deferred();
  let calls = 0;
  const load = () => { calls++; return pending.promise; };
  const first = cache.read('/animals', load);
  const second = cache.read('/animals', load);
  pending.resolve({ data: 'animals' });
  assert.deepEqual(await first, await second);
  await cache.read('/animals', load);
  assert.equal(calls, 1);
});

test('expired data is fetched again and different filters stay separate', async () => {
  let time = 0;
  const cache = createReadCache({ now: () => time, maxAgeMs: 30 });
  let calls = 0;
  const load = async () => ({ data: ++calls });
  await cache.read('/animals?type=Cow', load);
  await cache.read('/animals?type=Goat', load);
  time = 31;
  assert.equal((await cache.read('/animals?type=Cow', load)).data, 3);
});

test('errors are never cached and can be retried', async () => {
  const cache = createReadCache();
  await assert.rejects(cache.read('/dashboard', async () => { throw Error('offline'); }));
  assert.equal((await cache.read('/dashboard', async () => ({ data: 'fresh' }))).data, 'fresh');
});

test('a save invalidates old reads and prevents an in-flight response restoring stale data', async () => {
  const cache = createReadCache();
  const old = deferred();
  const oldRead = cache.read('/dashboard', () => old.promise);
  const finish = cache.beginMutation();
  finish();
  const fresh = await cache.read('/dashboard', async () => ({ data: 'after save' }));
  old.resolve({ data: 'before save' });
  await oldRead;
  assert.deepEqual(await cache.read('/dashboard', async () => { throw Error('should use fresh result'); }), fresh);
});

test('overlapping writes bypass caching until every write settles', async () => {
  const cache = createReadCache();
  const finishFirst = cache.beginMutation();
  const finishSecond = cache.beginMutation();
  let calls = 0;
  const load = async () => ({ data: ++calls });
  await cache.read('/dashboard', load);
  finishFirst();
  await cache.read('/dashboard', load);
  await cache.read('/dashboard', load);
  finishSecond();
  await cache.read('/dashboard', load);
  await cache.read('/dashboard', load);
  assert.equal(calls, 4);
});

test('switching accounts or logging out clears data and pending work', async () => {
  const cache = createReadCache();
  cache.setScope('owner-a');
  const old = deferred();
  const first = cache.read('/animals', () => old.promise);
  cache.setScope('owner-b');
  const second = await cache.read('/animals', async () => ({ data: 'B' }));
  old.resolve({ data: 'A' });
  await first;
  assert.deepEqual(await cache.read('/animals', async () => { throw Error('not needed'); }), second);
  cache.setScope(null);
  cache.setScope('owner-b');
  assert.equal((await cache.read('/animals', async () => ({ data: 'reloaded' }))).data, 'reloaded');
});

test('response storage is bounded and oversized payloads are not retained', async () => {
  const cache = createReadCache({ maxEntries: 2, maxEntryChars: 10 });
  let calls = 0;
  const load = async () => ({ data: String(++calls) });
  await cache.read('a', load);
  await cache.read('b', load);
  await cache.read('c', load);
  await cache.read('a', load);
  assert.equal(calls, 4);
  const large = async () => { calls++; return { data: 'x'.repeat(11) }; };
  await cache.read('large', large);
  await cache.read('large', large);
  assert.equal(calls, 6);
});

 test('a scoped mutation retains unrelated ready and in-flight module data', async () => {
  const cache = createReadCache();
  cache.prime('/crops', { data: 'rice' });
  const dairy = deferred();
  const read = cache.read('/dairy', () => dairy.promise);
  const finish = cache.beginMutation(key => key.startsWith('/animals'));
  assert.equal((await cache.read('/crops', () => { throw Error('Unrelated reload'); })).data, 'rice');
  dairy.resolve({ data: 'milk' }); await read; finish();
  assert.equal((await cache.read('/dairy', () => { throw Error('Unrelated reload'); })).data, 'milk');
});
