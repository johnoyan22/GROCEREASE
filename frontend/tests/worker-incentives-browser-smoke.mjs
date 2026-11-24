// Real AppRoutes, shells and module components. HTTP fixtures; no working database writes.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
const output = fileURLToPath(new URL('../../tmp/worker-incentives-browser/', import.meta.url)); await mkdir(output, { recursive: true });
const entry = '/__worker-navigation.js';
const server = await createServer({ logLevel: 'error', cacheDir: output+'vite-cache', server: { host: '127.0.0.1', port: 0, hmr: false }, plugins: [{
  name: 'worker-navigation-fixture',
  resolveId(id) { if (id === entry) return '\0worker-navigation'; },
  load(id) {
    if (id === '\0worker-navigation') return "import React from'react';import{createRoot}from'react-dom/client';import{BrowserRouter,Routes,Route}from'react-router-dom';import'/src/index.css';import AppRoutes from'/src/routes/AppRoutes.jsx';import SupervisorApp from'/src/components/Supervisor/SupervisorApp.jsx';const content=location.pathname.startsWith('/staff/')?React.createElement(Routes,null,React.createElement(Route,{path:'/staff/*',element:React.createElement(SupervisorApp,{basePath:'/staff'})})):React.createElement(AppRoutes);createRoot(document.getElementById('root')).render(React.createElement(BrowserRouter,null,content));";
  },
  configureServer(vite) {
    vite.middlewares.use(async (req, res, next) => {
      if (!/^\/staff\//.test(req.url || '')) return next();
      res.setHeader('Content-Type', 'text/html');
      res.end(await vite.transformIndexHtml('/staff/worker-incentives', '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"/></head><body><div id="root"></div><script type="module" src="'+entry+'"></script></body></html>'));
    });
  },
}] });
await server.listen(); const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
const paged = (data, page = 1, total = data.length, last = 1) => ({ data, current_page: page, total, last_page: last });
const worker = { worker_id: 7, full_name: 'Casey Worker', work_type: 'picker_packer', status: 'active', orders_contributed: 1, credit_units: 1000, earned_centavos: 1001, unpaid_centavos: 1001, paid_centavos: 0 };
const summary = { earned_centavos: 1001, unpaid_centavos: 1001, paid_centavos: 0, distinct_orders: 1, credit_units: 1000 };
const plan = { id: 3, name: 'Browser fixture plan', status: 'inactive', version: 1, latest_rate_centavos: 1001, latest_effective_on: '2026-11-20', current_rate_centavos: 1001, capacity_centavos: 0, allocated_centavos: 0, committed_centavos: 0, earned_centavos: 0, unpaid_centavos: 0 };
let browser;
try {
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'msedge', headless: true });
  for (const width of [1440, 390]) for (const prefix of ['admin', 'supervisor', 'staff']) {
    const admin = prefix === 'admin', role = admin ? 'admin' : 'supervisor';
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    await context.addCookies([{ name: 'XSRF-TOKEN', value: 'qa', url: origin }]);
    await context.route('**/sanctum/csrf-cookie', route => route.fulfill({ status: 204 }));
    let failRead = false, failWrite = true, created = false; const writes = [], reads = [], errors = [];
    await context.route('**/api/**', async route => {
      const request = route.request(), url = new URL(request.url()), path = url.pathname;
      const respond = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (path === '/api/user') return respond({ id: 1, email: role+'@fixture.test', role: { slug: role, name: role }, profile: { first_name: 'QA', last_name: 'Account' } });
      if (!path.includes('worker-incentives')) return respond({ message: 'Unexpected fixture API: '+path }, 501);
      if (request.method() === 'POST') {
        const body = request.postDataJSON(); writes.push({ path, body });
        assert.match(body.idempotency_key, /^[a-f0-9-]{36}$/); assert.equal(body.actor_id, undefined);
        if (failWrite) { failWrite = false; return route.abort('failed'); }
        created = true; return respond({ result: { id: 3 } });
      }
      reads.push(url.search);
      if (path.endsWith('/options')) return respond({ stores: paged([{ store_id: 1, store_name: 'Scoped fixture store', status: 'active' }]), today: '2026-11-20' });
      if (failRead) return respond({ message: 'Temporary incentive API error' }, 503);
      if (path.endsWith('/workers/7')) return respond({ worker, records: paged([{ id: 11, order_reference: 'GE-ORD-00000002', role: 'picking', credit_units: 500, amount_centavos: 501, earned_at: '2026-11-20 07:00:00' }]) });
      if (path.includes('/records/payment/')) return respond({ record: { id: 1, amount_centavos: 1001, worker_name: worker.full_name, status: 'payment_recorded' }, records: paged([]), correction: null });
      const section = url.searchParams.get('section'), page = Number(url.searchParams.get('page') || 1);
      const rows = section === 'plans' ? (created ? [plan] : []) : section === 'workers' ? [worker] : [{ type: 'payment', id: 1, reference: 'WIP-00000001', worker_name: worker.full_name, amount_centavos: 1001, status: 'payment_recorded', occurred_at: '2026-11-20 07:00:00' }];
      return respond({ store: { store_id: 1, store_name: 'Scoped fixture store' }, today: '2026-11-20', mode: url.searchParams.get('mode'), summary, records: paged(rows, page, section === 'workers' ? 25 : rows.length, section === 'workers' ? 2 : 1) });
    });
    const page = await context.newPage(); page.on('pageerror', error => { errors.push(error.message); console.error('Browser error:', error.message); });
    const pathname = '/'+prefix+'/worker-incentives';
    await page.goto(origin+pathname+(admin ? '?store=1&mode=test' : '?mode=test'));
    await page.getByRole('heading', { name: 'Worker Tip Incentive Management', exact: true }).waitFor();
    const menu = page.getByRole('button', { name: 'Open navigation', exact: true });
    if (width < 768) await menu.click();
    const links = page.locator('aside nav a');
    const labels = await links.allTextContents();
    const index = labels.findIndex(label => label.includes('Worker Tip Incentives'));
    assert.ok(index > 0); assert.ok(labels[index-1].includes(admin ? 'Financial Setup' : 'Store Workers'));
    const link = page.getByRole('link', { name: 'Worker Tip Incentives', exact: true });
    assert.equal(await link.getAttribute('href'), pathname); assert.equal(await link.getAttribute('aria-current'), 'page');
    await link.click();
    if (width < 768) { await page.getByRole('dialog').waitFor({ state: 'detached' }); await menu.click(); await page.keyboard.press('Escape'); await page.getByRole('dialog').waitFor({ state: 'detached' }); }
    if (admin) {
      await page.getByLabel('Store', { exact: true }).selectOption('1');
      await page.getByRole('button', { name: '+ Create inactive plan', exact: true }).click();
      await page.getByLabel('Plan name', { exact: true }).fill('Browser fixture plan');
      await page.getByLabel('Incentive per full order credit (PHP)').fill('10.01');
      await page.getByLabel('Reason', { exact: true }).fill('Fixture approval only');
      await page.getByRole('dialog').getByRole('button', { name: 'Create inactive plan', exact: true }).click();
      await page.getByRole('button', { name: 'Retry same request', exact: true }).waitFor();
      const key = writes.at(-1).body.idempotency_key;
      assert.equal(await page.getByLabel('Plan name', { exact: true }).isDisabled(), true);
      await page.getByRole('button', { name: 'Retry same request', exact: true }).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' }); assert.equal(writes.at(-1).body.idempotency_key, key);
      await page.getByText(plan.name, { exact: true }).waitFor();
    } else {
      await page.getByText(worker.full_name, { exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Allocation Rules', exact: true }).count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Record payment already made', exact: true }).count(), 0);
      assert.equal(await page.getByLabel('Store', { exact: true }).count(), 0);
      const cells = await page.locator('tbody tr').first().locator('td').allTextContents(); assert.equal(cells[2], '1'); assert.equal(cells[3], '1');
      await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.getByText(/25 records.*Page 2 of 2/).waitFor();
      assert.ok(reads.some(query => query.includes('page=2')));
      await page.getByRole('button', { name: 'View Details', exact: true }).click();
      await page.getByRole('heading', { name: 'Worker incentive details', exact: true }).waitFor();
      await page.reload(); await page.getByRole('heading', { name: 'Worker incentive details', exact: true }).waitFor();
      await page.goBack(); await page.getByRole('dialog').waitFor({ state: 'detached' });
      await page.goForward(); await page.getByRole('heading', { name: 'Worker incentive details', exact: true }).waitFor();
      await page.keyboard.press('Escape'); await page.getByRole('dialog').waitFor({ state: 'detached' });
    }
    failRead = true; await page.getByRole('button', { name: 'Incentive Records', exact: true }).click(); await page.getByRole('alert').last().waitFor();
    failRead = false; await page.getByRole('button', { name: 'Retry', exact: true }).last().click(); await page.getByText('WIP-00000001', { exact: true }).waitFor();
    await Promise.all([page.waitForResponse(response => response.url().includes('worker-incentives') && response.url().includes('mode=actual') && response.url().includes('section=records')), page.getByLabel('Record mode', { exact: true }).selectOption('actual')]);
    await page.getByText('WIP-00000001', { exact: true }).waitFor(); assert.ok(reads.some(query => query.includes('mode=actual')));
    await page.getByRole('button', { name: 'View Details', exact: true }).click(); await page.getByRole('heading', { name: 'Incentive record details', exact: true }).waitFor();
    await page.getByText(/^Payment record #1/).waitFor();
    assert.equal(await page.getByRole('button', { name: 'View private payment reference', exact: true }).count(), admin ? 1 : 0);
    await page.keyboard.press('Escape'); await page.getByRole('dialog').waitFor({ state: 'detached' });
    await page.screenshot({ path: output+prefix+'-'+width+'.png', fullPage: true });
    assert.deepEqual(errors, []); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth+1), true);
    if (!admin) assert.equal(writes.length, 0);
    console.log('PASS: '+prefix+' real routes/navigation, active placement, direct refresh/history, scoped tabs, errors/retry, pagination, mode isolation and mobile overflow at '+width+'px.');
    await context.close();
  }
} finally { await browser?.close(); await server.close(); }
