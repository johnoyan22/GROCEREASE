import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { getBatchCost, getReportStores, submitStockReceipt, updateBatchCost } from '../src/services/api.js';

let previous;
beforeEach(() => { previous = Object.getOwnPropertyDescriptor(globalThis, 'document'); Object.defineProperty(globalThis, 'document', { configurable: true, value: { cookie: 'XSRF-TOKEN=cost%3Dqa' } }); });
afterEach(() => { if (previous) Object.defineProperty(globalThis, 'document', previous); else delete globalThis.document; });
const json = value => new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });

test('receiving submits exact decimal strings, distinguishes unknown and zero, and omits forged internal costs', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => { if (url.endsWith('/sanctum/csrf-cookie')) return json({}); calls.push({ url, options, body: JSON.parse(options.body) }); return json({ receipt: { id: 1 } }); });
  for (const value of [null, '0.00', '24.00']) await submitStockReceipt(7, { operation_id: 'same-operation', quantity: 2, received_date: '2026-11-24', expiry_date: null, description: 'Delivery', unit_purchase_cost: value, unit_purchase_cost_centavos: 999, actor_id: 1 });
  assert.deepEqual(calls.map(call => call.body.unit_purchase_cost), [null, '0.00', '24.00']);
  for (const call of calls) { assert.equal(call.body.unit_purchase_cost_centavos, undefined); assert.equal(call.body.actor_id, undefined); assert.equal(call.options.headers['X-XSRF-TOKEN'], 'cost=qa'); assert.equal(call.options.credentials, 'include'); }
});
test('cost correction retries preserve version, decimal string and operation identity', async t => {
  const payload = { unit_purchase_cost: '20.00', expected_cost_version: 2, reason: 'Reviewed supplier receipt', operation_id: 'same-key' }, calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => { if (url.endsWith('/sanctum/csrf-cookie')) return json({}); calls.push(JSON.parse(options.body)); assert.equal(options.method, 'PUT'); assert.ok(url.endsWith('/supervisor/batches/3/cost')); return json({}); });
  await updateBatchCost(3, payload); await updateBatchCost(3, payload);
  assert.deepEqual(calls, [payload, payload]);
});
test('bounded cost history and report-store reads carry cancellation and private cache settings', async t => {
  const signal = new AbortController().signal, calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => { calls.push(new URL(url, 'http://fixture')); assert.equal(options.signal, signal); assert.equal(options.credentials, 'include'); assert.equal(options.cache, 'no-store'); return json({}); });
  await getBatchCost(3, { page: 2, signal }); await getReportStores({ q: 'Metro & Branch', page: 4, signal });
  assert.equal(calls[0].searchParams.get('page'), '2'); assert.equal(calls[1].searchParams.get('q'), 'Metro & Branch'); assert.equal(calls[1].searchParams.get('page'), '4');
});
