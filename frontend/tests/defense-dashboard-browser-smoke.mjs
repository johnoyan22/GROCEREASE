// Real dashboard and refresh hook with controlled HTTP values. No accounts or working data are changed.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const output = fileURLToPath(new URL('../../tmp/defense-dashboard-browser/', import.meta.url));
await mkdir(output, { recursive: true });
const source = `import React from'react';import{createRoot}from'react-dom/client';import{BrowserRouter}from'react-router-dom';import'/src/index.css';import Dashboard from'/src/pages/admin/AdminDashboard.jsx';createRoot(document.getElementById('root')).render(React.createElement(BrowserRouter,null,React.createElement('main',{className:'p-4'},React.createElement(Dashboard))));`;
const entry = '/__defense-dashboard.js';
const server = await createServer({ logLevel: 'error', cacheDir: output + 'vite-cache', server: { host: '127.0.0.1', port: 0, hmr: false }, plugins: [{ name: 'defense-dashboard-check', resolveId(id) { if (id === entry) return '\0defense-dashboard'; }, load(id) { if (id === '\0defense-dashboard') return source; }, configureServer(vite) { vite.middlewares.use(async (req, res, next) => { if (!req.url?.startsWith('/__defense-dashboard?')) return next(); res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/__defense-dashboard', '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><div id="root"></div><script type="module" src="' + entry + '"></script></body></html>')); }); } }] });
await server.listen(); const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
let browser;
try {
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'msedge', headless: true });
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    const errors = []; let available = 19400, reads = 0;
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/dashboard/summary', route => {
      assert.equal(route.request().method(), 'GET'); reads++;
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({
        role: 'admin', server_time: '2026-11-28T09:00:00Z', total_users: 8, active_orders: 2, low_stock_products: 0, cop_restricted_accounts: 0,
        todays_sales_centavos: 30000, todays_completed_sales_centavos: 30000, service_charge_pool_centavos: 0,
        subscription_revenue_centavos: 100000, unallocated_subscription_centavos: 80000, incentive_contributions_centavos: 20000,
        incentive_available_centavos: available, incentive_reserved_centavos: 600, incentive_unpaid_centavos: 600, incentive_recorded_payouts_centavos: 0,
        active_incentive_plans: 1, service_fee_enabled_stores: 0, financial_store_count: 2,
        financial_basis: 'Subscription and incentive balances come from the ledger. Unpaid earnings are included in reserved funding. Unallocated receipts are not profit.',
        roles: ['Shopper','Inventory Worker','Supervisor','Admin'].map((name, i) => ({ name, slug: String(i), user_count: 2 })), low_stock_records: [], restricted_accounts: [],
      }) });
    });
    await page.goto(origin + '/__defense-dashboard?width=' + width);
    const value = label => page.getByText(label, { exact: true }).locator('..');
    await value('Available Outside Plans').getByText('₱194.00', { exact: true }).waitFor();
    await value('Verified Subscriptions').getByText('₱1,000.00', { exact: true }).waitFor();
    await value('Reserved Funding').getByText('₱6.00', { exact: true }).waitFor();
    await value('Earned Unpaid').getByText('₱6.00', { exact: true }).waitFor();
    assert.equal(await page.getByText('Not configured', { exact: true }).count(), 0);
    assert.equal(await page.getByText('Pending an approved allocation formula.', { exact: true }).count(), 0);
    assert.equal(await page.locator('select').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);
    await page.screenshot({ path: output + width + '.png', fullPage: true });
    available = 19000;
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await value('Available Outside Plans').getByText('₱190.00', { exact: true }).waitFor();
    available = 18800;
    await page.evaluate(() => window.dispatchEvent(new Event('grocerease-data-changed')));
    await value('Available Outside Plans').getByText('₱188.00', { exact: true }).waitFor();
    assert.ok(reads >= 3); assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS: database/API-backed card rendering, distinct funding labels, explicit/event refresh, and no horizontal overflow at ' + width + 'px.');
  }
} finally { await browser?.close(); await server.close(); }
