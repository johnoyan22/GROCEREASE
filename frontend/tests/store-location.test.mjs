import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { coordinatePair, automaticStore, rememberPreferredStore, readPreferredStore, PREFERRED_STORE_KEY } from '../src/services/storeLocation.js';
import { searchPublicStores, findNearbyStores, getPublicStore, createAdminStore } from '../src/services/api.js';

test('coordinate pairs accept legitimate zero and reject missing, unpaired, nonfinite and out-of-range positions', () => {
  assert.deepEqual(coordinatePair({ latitude: '0', longitude: 0 }), { latitude: 0, longitude: 0 });
  assert.deepEqual(coordinatePair({ latitude: -90, longitude: 180 }), { latitude: -90, longitude: 180 });
  for (const pair of [{}, { latitude: 0 }, { latitude: '', longitude: 0 }, { latitude: ' ', longitude: 0 }, { latitude: true, longitude: 0 }, { latitude: NaN, longitude: 0 }, { latitude: 0, longitude: Infinity }, { latitude: -91, longitude: 0 }, { latitude: 0, longitude: 181 }]) assert.equal(coordinatePair(pair), null);
});

test('first-choice GPS selection needs margin, good accuracy and an unambiguous nearest candidate', () => {
  const pick = (distances, extra = {}) => automaticStore({ stores: distances.map((distance_m, i) => ({ store_id: i + 1, distance_m })), radius_m: 100, source: 'gps', accuracy: 5, eligible: true, ...extra });
  assert.equal(pick([20, 50]).store_id, 1);
  for (const args of [[[], {}], [[20, 25], {}], [[20, 20], {}], [[95], {}], [[20], { accuracy: 80 }], [[20], { accuracy: NaN }], [[20], { accuracy: -1 }], [[20], { eligible: false }], [[51], { radius_m: 50 }], [[20], { radius_m: 500 }], [[-1], {}]]) assert.equal(pick(...args), null);
  assert.equal(pick([20], { radius_m: 50, accuracy: 5 }).store_id, 1);
  assert.equal(pick([49], { radius_m: 50, accuracy: 1 }), null);
  assert.equal(pick([25, 25.5], { source: 'manual' }), null);
  assert.equal(pick([25, 30], { source: 'manual' }).store_id, 1);
});

test('guest persistence contains only an untrusted store ID, never coordinates or authorization', () => {
  const values = new Map(), storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  rememberPreferredStore(storage, 7);
  assert.deepEqual(JSON.parse(values.get(PREFERRED_STORE_KEY)), { store_id: 7 });
  assert.equal(readPreferredStore(storage), 7);
  for (const value of ['null', '{}', 'not-json', '{"store_id":-1}', '{"store_id":"7"}']) { values.set(PREFERRED_STORE_KEY, value); assert.equal(readPreferredStore(storage), null); }
});

let previousDocument;
const json = data => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
beforeEach(() => { previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document'); Object.defineProperty(globalThis, 'document', { configurable: true, value: { cookie: 'XSRF-TOKEN=fixture' } }); });
afterEach(() => { if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument); else delete globalThis.document; });

test('discovery keeps coordinates out of URLs, whitelists data and remains cancellable with CSRF protection', async t => {
  const calls = [], controller = new AbortController();
  t.mock.method(globalThis, 'fetch', async (url, options) => { if (url.endsWith('/csrf-cookie')) return new Response(null, { status: 204 }); calls.push({ url, options }); return json({ stores: [] }); });
  await searchPublicStores({ q: 'Cebu & north', page: 2, signal: controller.signal });
  await getPublicStore(7, { signal: controller.signal });
  await findNearbyStores({ latitude: 0, longitude: 0, radius: 9999, user_id: 2 }, { signal: controller.signal });
  assert.ok(calls[0].url.includes('q=Cebu+%26+north&page=2'));
  assert.ok(calls[1].url.endsWith('/public/stores/7'));
  assert.ok(calls[2].url.endsWith('/public/stores/nearby'));
  assert.equal(calls[2].options.method, 'POST');
  assert.deepEqual(JSON.parse(calls[2].options.body), { latitude: 0, longitude: 0 });
  for (const call of calls) { assert.equal(call.options.cache, 'no-store'); assert.equal(call.options.credentials, 'include'); assert.equal(call.options.signal, controller.signal); }
  assert.equal(calls[2].options.headers['X-XSRF-TOKEN'], 'fixture');
});

test('Admin coordinate writes preserve zero and explicit confirmation without accepting privileged fields', async t => {
  let body;
  t.mock.method(globalThis, 'fetch', async (url, options) => { if (url.endsWith('/csrf-cookie')) return new Response(null, { status: 204 }); body = JSON.parse(options.body); return json({}); });
  await createAdminStore({ store_name: 'DEMO Origin', address: 'Test', latitude: 0, longitude: 0, location_confirmed: true, is_demo: true, location_confirmed_at: 'spoof', store_id: 999 });
  assert.deepEqual(body, { store_name: 'DEMO Origin', address: 'Test', latitude: 0, longitude: 0, location_confirmed: true, is_demo: true });
});
