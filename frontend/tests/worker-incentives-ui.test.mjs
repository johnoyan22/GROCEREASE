import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { incentivePayload, creditLabel, ratePreview } from '../src/services/worker-incentives.js';

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost:5173/' });
for (const name of ['window','document','sessionStorage','HTMLElement','HTMLInputElement','HTMLTextAreaElement','Event','MouseEvent']) Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; };
const { act, createElement } = await import('react');
const { createRoot } = await import('react-dom/client');
let server, Workspace, MemoryRouter, root, calls, read, write;
const paged = (data, page = 1, total = data.length, last = 1) => ({ data, current_page: page, total, last_page: last });
const worker = { worker_id: 7, full_name: 'Casey Worker', work_type: 'picker_packer', status: 'active', handover_date: '2026-11-20', orders_completed: 1, settlement_status: 'Unpaid', orders_contributed: 1, credit_units: 1000, earned_centavos: 1001, unpaid_centavos: 1001, paid_centavos: 0 };
const summary = { earned_centavos: 1001, unpaid_centavos: 1001, paid_centavos: 0, distinct_orders: 1, credit_units: 1000 };
const plan = { id: 3, name: 'Funded plan', status: 'inactive', version: 1, latest_rate_centavos: 1001, latest_effective_on: '2026-11-20', current_rate_centavos: 1001, capacity_centavos: 0, allocated_centavos: 0, committed_centavos: 0, earned_centavos: 0, unpaid_centavos: 0 };
const earnings = [{ id: 11, order_reference: 'GE-ORD-00000002', order_id: 2, role: 'picking', credit_units: 500, amount_centavos: 501, earned_at: '2026-11-20 07:20:00', payment_id: null }, { id: 12, order_reference: 'GE-ORD-00000002', order_id: 2, role: 'packing', credit_units: 500, amount_centavos: 500, earned_at: '2026-11-20 07:20:00', payment_id: null }];
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const btn = name => [...document.querySelectorAll('button')].find(el => el.textContent.trim() === name);
const control = name => [...(document.querySelector('dialog') ?? document).querySelectorAll('label')].find(el => el.childNodes[0]?.textContent.trim() === name)?.querySelector('input,select,textarea');
async function settle() { await act(async () => { await new Promise(resolve => setTimeout(resolve, 15)); }); }
async function click(name) { assert.ok(btn(name), name); await act(async () => btn(name).click()); await settle(); }
async function fill(name, value) {
  const el = control(name); assert.ok(el, name);
  await act(async () => {
    if (el.tagName === 'SELECT') { el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); }
    else { Object.getOwnPropertyDescriptor(el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); }
  }); await settle();
}
async function mount(role = 'supervisor', search = '') {
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(createElement(MemoryRouter, { initialEntries: ['/'+role+'/worker-incentives'+search] }, createElement(Workspace, { role })))); await settle();
}
before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  Workspace = (await server.ssrLoadModule('/src/components/worker-incentives/WorkerIncentiveWorkspace.jsx')).default;
  MemoryRouter = (await import('react-router-dom')).MemoryRouter;
});
beforeEach(t => {
  calls = []; sessionStorage.clear(); document.cookie = 'XSRF-TOKEN=fixture';
  write = async () => json({ result: { id: 3 } });
  read = async url => {
    if (url.pathname.endsWith('/options')) return json({ stores: paged([{ store_id: 1, store_name: 'Scoped store', status: 'active' }]), today: '2026-11-20' });
    if (url.pathname.endsWith('/evidence')) return json({ reference: 'PRIVATE EVIDENCE ONLY FOR ADMIN', reason: 'Recorded externally' });
    if (/\/workers\/9$/.test(url.pathname)) return json({ message: 'Worker not found in your store' }, 404);
    if (/\/workers\/7$/.test(url.pathname)) return json({ worker, records: paged(earnings) });
    if (/\/records\/payment\/1$/.test(url.pathname)) return json({ record: { id: 1, type: 'payment', status: 'payment_recorded', amount_centavos: 1001, worker_name: worker.full_name }, payment: { id: 1 }, records: paged([]), correction: null });
    const section = url.searchParams.get('section');
    if (section === 'proceeds') return json({ records: paged([{ id: 42, paid_on: '2026-11-20', available_centavos: 500 }]) });
    if (section === 'allocation_rules') return json({ store: {store_id:1,store_name:'Scoped store'}, today:'2026-11-20', proceeds:{verified_receipt_count:1,available_centavos:500}, rule:{ plan, latest:{rate_centavos:1001,effective_on:'2026-11-20'}, effective:{rate_centavos:1001} } });
    return json({ store: { store_id: 1, store_name: 'Scoped store' }, today: '2026-11-20', mode: url.searchParams.get('mode'), summary,
      records: section === 'plans' ? paged([plan]) : section === 'records' ? paged([{ type: 'payment', id: 1, reference: 'WIP-00000001', worker_name: worker.full_name, amount_centavos: 1001, status: 'payment_recorded', occurred_at: '2026-11-20 07:20:00' }]) : paged([worker], Number(url.searchParams.get('page') || 1), 25, 2) });
  };
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    calls.push({ url, options });
    if (url.endsWith('/sanctum/csrf-cookie')) return new Response(null, { status: 204 });
    if (options.method === 'POST') return write(new URL(url, 'http://localhost:5173'), JSON.parse(options.body), options);
    return read(new URL(url, 'http://localhost:5173'), options);
  });
});
afterEach(async () => { if (root) await act(async () => root.unmount()); root = null; });
after(async () => { await server.close(); dom.window.close(); });

test('Supervisor opens one daily earnings table with exact columns and no privileged controls', async () => {
  await mount();
  assert.match(document.body.textContent, /Worker Earnings/);
  assert.equal(btn('Earned Incentives'),undefined); assert.equal(btn('Incentive Records'),undefined);
  assert.deepEqual([...document.querySelectorAll('thead th')].map(el=>el.textContent), ['Worker','Date','Orders completed','Credits','Amount earned','Status']);
  assert.equal(btn('Allocation Rules'), undefined); assert.equal(btn('Record payment already made'), undefined);
  assert.equal(control('Store'), undefined); assert.match(document.body.textContent, /Casey Worker/);
  assert.equal(document.querySelectorAll('tbody tr').length, 1);
  const cells = [...document.querySelector('tbody tr').children].map(el => el.textContent);
  assert.equal(cells[2], '1'); assert.equal(cells[3], '1');
  await click('Next'); assert.ok(calls.some(c => new URL(c.url, 'http://localhost:5173').searchParams.get('page') === '2'));
  assert.equal(control('Record mode'), undefined);
  assert.ok(calls.every(c => !c.url.includes('mode='))); assert.equal(calls.filter(c => c.options.method === 'POST').length, 0);
});

test('stale worker searches cannot overwrite a newer result and network errors remain retryable', async () => {
  const original = read; let finish;
  read = async (url, options) => url.searchParams.get('q') === 'old' ? new Promise(resolve => { finish = resolve; }) : url.searchParams.get('q') === 'new' ? json({ store: { store_id: 1, store_name: 'Scoped store' }, summary, records: paged([{ ...worker, full_name: 'Newest result' }]) }) : original(url, options);
  await mount(); await fill('Search workers', 'old'); await fill('Search workers', 'new');
  const old = calls.find(c => c.url.includes('q=old')); assert.equal(old.options.signal.aborted, true);
  await act(async () => finish(json({ records: paged([{ ...worker, full_name: 'Obsolete result' }]) }))); await settle();
  assert.match(document.body.textContent, /Newest result/); assert.doesNotMatch(document.body.textContent, /Obsolete result/);
  read = async () => { throw new TypeError('Network unavailable'); }; await click('Refresh');
  assert.match(document.body.textContent, /Network unavailable/); assert.doesNotMatch(document.body.textContent, /No matching incentive records/);
  read = original; await click('Retry'); assert.match(document.body.textContent, /Casey Worker/);
});

test('an uncertain Admin rule submission keeps its key and immutable fields for a safe same-request retry', async () => {
  const posts = []; write = async (_url, body) => { posts.push(body); return posts.length === 1 ? json({ message: 'Outcome uncertain' }, 503) : json({ result: { id: 3 } }); };
  await mount('admin', '?store=1'); assert.ok(btn('Earnings')); await click('Allocation Rules'); await click('Edit incentive rule');
  await fill('Credits required', '3'); await fill('Incentive amount (\u20b1)', '1.50'); assert.match(document.body.textContent,/3 credits =.*1\.50/);
  await click('Save incentive rule'); assert.match(document.body.textContent, /Outcome uncertain/);
  assert.equal(document.querySelector('button[aria-label="Close dialog"]').disabled, true); assert.equal(control('Incentive amount (\u20b1)').disabled, false);
  assert.equal(control('Incentive amount (\u20b1)').closest('fieldset').disabled, true);
  await click('Retry same request'); assert.equal(posts.length, 2); assert.deepEqual(posts[0], posts[1]);
  assert.match(posts[0].idempotency_key, /^[a-f0-9-]{36}$/); assert.equal(posts[0].status, undefined); assert.equal(posts[0].actor_id, undefined);
  assert.equal(document.querySelector('dialog'), null);
});

test('selected unpaid entries determine the displayed amount and the payload contains only identities and attestation', async () => {
  const posts = []; write = async (_url, body) => { posts.push(body); return json({ result: { id: 1 } }); };
  await mount('admin', '?store=1'); await click('View details'); await click('Record payment already made');
  const dialog = document.querySelector('dialog');
  for (const el of dialog.querySelectorAll('input[type="checkbox"]')) await act(async () => el.click()); await settle();
  assert.match(dialog.textContent, /2 selected/); assert.match(dialog.textContent, /10.01/);
  await fill('Private payment reference', 'Private external receipt'); await fill('Reason', 'Already paid fixture');
  const submit = [...dialog.querySelectorAll('button')].find(el => el.textContent === 'Record payment already made');
  await act(async () => submit.click()); await settle();
  assert.equal(posts.length, 1); assert.deepEqual(posts[0].earning_ids, [11,12]); assert.equal(posts[0].already_paid, true);
  assert.equal(posts[0].amount, undefined); assert.equal(posts[0].credit_units, undefined); assert.equal(posts[0].worker_id, 7);
});

test('Admin allocates verified subscription proceeds and daily earnings remain unpaid', async () => {
  const posts = [];
  write = async (url, body) => { posts.push({ url, body }); return json({ result: { id: 42 } }); };
  await mount('admin', '?store=1&tab=rules');
  await click('Add fund');
  assert.equal(control('Verified subscription receipt'), undefined);
  await fill('Amount (\u20b1)', '1.50');
  assert.equal(control('Reason'), undefined);
  const action = [...document.querySelector('dialog').querySelectorAll('button')].find(button => button.textContent === 'Add fund');
  await act(async () => action.click()); await settle();
  assert.equal(posts.length, 1);
  assert.match(posts[0].url.pathname, /\/stores\/1\/add_fund$/);
  assert.equal(posts[0].body.id, undefined);
  assert.equal(posts[0].body.amount, '1.50');
  await click('Earnings');
  assert.match(document.querySelector('tbody').textContent, /Casey Worker.*Unpaid/);
});

test('direct worker details are store-scoped and Supervisor payment details never fetch private evidence', async () => {
  await mount('supervisor', '?worker=9'); assert.match(document.body.textContent, /Worker not found in your store/);
  await click('Close'); await click('View details');
  assert.equal(btn('View private payment reference'), undefined); assert.equal(btn('Correct / review record'), undefined);
  assert.equal(calls.filter(c => c.url.includes('/evidence')).length, 0); assert.doesNotMatch(document.body.textContent, /PRIVATE EVIDENCE/);
});

test('payloads preserve exact money strings, omit invented balances and distinguish corrections from external payment review', () => {
  const base = { id: 3, expected_version: 2, amount: '10.01', reason: 'Reason', earned_centavos: 9999 };
  assert.deepEqual(incentivePayload('allocate', base, 'test', 'key'), { mode: 'test', idempotency_key: 'key', reason: 'Reason', id: 3, expected_version: 2, amount: '10.01' });
  assert.equal(incentivePayload('correct_payment', { ...base, kind: 'review_external_payment' }, 'test', 'key').confirm_no_payment_made, undefined);
  assert.equal(ratePreview('0.50'),150); assert.equal(ratePreview('0.75'),225);
  assert.equal(creditLabel(500), '0.5'); assert.equal(creditLabel(1000), '1'); assert.equal(creditLabel(1500), '1.5');
});
