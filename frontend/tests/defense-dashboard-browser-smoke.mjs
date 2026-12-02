// Real dashboard and refresh hook with controlled HTTP values. No accounts or working data are changed.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const output = fileURLToPath(new URL('../../tmp/defense-dashboard-browser/', import.meta.url));
await mkdir(output, { recursive: true });
const source = `import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route,Outlet}from'react-router-dom';import'/src/index.css';import Dashboard from'/src/pages/admin/AdminDashboard.jsx';import Layout from'/src/components/admin/AdminLayout.jsx';const context={user:{profile:{first_name:'Admin',last_name:''},role:{name:'Admin'}}};function App(){return React.createElement(MemoryRouter,{initialEntries:['/admin/dashboard']},React.createElement(Routes,null,React.createElement(Route,{element:React.createElement(Outlet,{context})},React.createElement(Route,{path:'/admin/dashboard',element:React.createElement(Layout,null,React.createElement(Dashboard))}))));}createRoot(document.getElementById('root')).render(React.createElement(App));`;
const entry = '/__defense-dashboard.js';
const server = await createServer({ logLevel: 'error', cacheDir: output + 'vite-cache', server: { host: '127.0.0.1', port: 0, hmr: false }, plugins: [{ name: 'defense-dashboard-check', resolveId(id) { if (id === entry) return '\0defense-dashboard'; }, load(id) { if (id === '\0defense-dashboard') return source; }, configureServer(vite) { vite.middlewares.use(async (req, res, next) => { if (!req.url?.startsWith('/__defense-dashboard?')) return next(); res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/__defense-dashboard', '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><div id="root"></div><script type="module" src="' + entry + '"></script></body></html>')); }); } }] });
await server.listen(); const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
let browser;
try {
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'msedge', headless: true });
  for (const [width, height] of [[1366, 768], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = []; let available = 19400, reads = 0;
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/dashboard/summary', route => {
      assert.equal(route.request().method(), 'GET'); reads++;
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({
        role: 'admin', server_time: '2026-11-28T09:00:00Z', total_users: 8, registered_stores: 4, active_stores: 3,
        paid_subscriptions: 2, pending_subscriptions: 1, overdue_subscriptions: 1,
        subscription_revenue_centavos: 100000, incentive_total_funding_centavos: available + 600 + 0,
        incentive_available_centavos: available, incentive_reserved_centavos: 600, incentive_disbursed_centavos: 0,
        roles: [
          { name: 'Admin', slug: 'admin', user_count: 1 }, { name: 'Supervisor', slug: 'supervisor', user_count: 2 },
          { name: 'Inventory Worker', slug: 'inventory_worker', user_count: 2 }, { name: 'Shopper', slug: 'shopper', user_count: 3 },
        ],
      }) });
    });
    await page.goto(origin + '/__defense-dashboard?width=' + width);
    await page.getByText('Available incentive funds', { exact: true }).locator('..').getByText('₱194.00', { exact: true }).waitFor();
    await page.getByText('Verified subscription receipts', { exact: true }).locator('..').getByText('₱1,000.00', { exact: true }).waitFor();
    await page.getByText('Reserved funds', { exact: true }).locator('..').getByText('₱6.00', { exact: true }).waitFor();
    await page.getByText('Recorded disbursements', { exact: true }).locator('..').getByText('₱0.00', { exact: true }).waitFor();
    await page.getByText('Allocated incentive funds', { exact: true }).locator('..').getByText('₱6.00', { exact: true }).waitFor();
    assert.equal(await page.getByText('Admin Dashboard', { exact: true }).count(), 1);
    assert.equal(await page.getByRole('img', { name: /User account distribution/ }).count(), 1);
    assert.equal(await page.locator('select').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);
    await page.screenshot({ path: output + width + '.png', fullPage: true });
    available = 19000;
    await page.getByRole('button', { name: 'Refresh dashboard', exact: true }).click();
    await page.getByText('₱190.00', { exact: true }).waitFor();
    available = 18800;
    await page.evaluate(() => window.dispatchEvent(new Event('grocerease-data-changed')));
    await page.getByText('₱188.00', { exact: true }).waitFor();
    assert.ok(reads >= 3); assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS: database/API-backed card rendering, distinct funding labels, explicit/event refresh, and no horizontal overflow at ' + width + 'px.');
  }
} finally { await browser?.close(); await server.close(); }
