import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const server = await createServer({
  logLevel: 'error',
  cacheDir: fileURLToPath(new URL('../../tmp/staff-activity-vite/', import.meta.url)),
  server: { host: '127.0.0.1', port: 0, hmr: false },
});
await server.listen();
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
const store = { store_id: 2, store_name: 'QA Store', address: 'Cebu', status: 'active' };
let browser;
try {
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'msedge', headless: true });
  for (const role of ['supervisor', 'inventory_worker']) {
    const supervisor = role === 'supervisor';
    const base = supervisor ? '/supervisor' : '/inventory';
    const context = await browser.newContext({ viewport: { width: supervisor ? 1366 : 390, height: 844 }, hasTouch: !supervisor });
    await context.addCookies([{ name: 'XSRF-TOKEN', value: 'test', url: origin }]);
    const unread = { products: 1, orders: 2, low_stock: 1 };
    const originalThrough = { products: 3, orders: 2, low_stock: 5 };
    const acknowledged = [];
    const pagination = { current_page: 1, last_page: 1, total: 0, per_page: 10 };
    await context.route(/\/(?:api|sanctum)\//, route => {
      const request = route.request();
      const url = new URL(request.url());
      const send = (json, status = 200) => route.fulfill({ json, status });
      if (url.pathname === '/api/user') return send({
        id: 10, role: { slug: role, name: role }, email: 'fixture@example.test', profile: { first_name: 'QA', last_name: 'Staff' },
      });
      if (url.pathname === '/api/staff/store') return send({ store });
      if (url.pathname === '/api/staff/activity') return send({
        store_id: 2, unread,
        through: Object.fromEntries(Object.entries(unread).map(([area, count]) => [area, count ? originalThrough[area] : null])),
        recent: {
          products: [{ id: 3, title: 'Product added', subject: 'Fixture rice', created_at: '2026-12-05 06:00:00', unread: unread.products > 0 }],
          orders: [{ id: 2, title: 'New order', subject: 'GE-ORD-00000023', created_at: '2026-12-05 06:03:00', unread: unread.orders > 0 }],
        },
      });
      if (url.pathname.startsWith('/api/staff/activity/')) {
        const area = url.pathname.split('/')[4];
        assert.equal(request.method(), 'PUT');
        assert.deepEqual(request.postDataJSON(), { store: 2, through: originalThrough[area] });
        unread[area] = 0;
        acknowledged.push(area);
        return send({ message: 'Read' });
      }
      if (url.pathname === '/api/staff/low-stock-notifications') return send({ store, pagination, notifications: [], unread_count: unread.low_stock });
      if (url.pathname === '/api/inventory/low-stock') return send({ store, pagination, inventory: [] });
      if (url.pathname === '/api/inventory/items') return send({ store, inventory: [], categories: [] });
      if (url.pathname.endsWith('/orders') || url.pathname === '/api/supervisor/order-queue') return send({ store, orders: [], pagination });
      if (url.pathname === '/api/dashboard/summary') return send({ role, recent_activity: [], recent_low_stock_reports: [], recent_adjustments: [], recent_receipts: [] });
      return send({});
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + base + '/notifications');
    async function waitForCount(count) {
      await page.waitForFunction(count => {
        const link = document.querySelector('header a[href$="/notifications"]');
        return link && link.getAttribute('aria-description') === (count ? `${count} unread updates` : null);
      }, count, { timeout: 15000 });
    }
    await waitForCount(4);
    await page.getByText('Product added · Fixture rice').waitFor();
    await page.getByText(/New order.*GE-ORD-00000023/).waitFor();
    assert.deepEqual(acknowledged, []);
    await page.getByRole('link', { name: 'Open products' }).click();
    await waitForCount(3);
    const nav = page.getByRole('navigation', { name: supervisor ? 'Supervisor pages' : 'Inventory navigation' });
    async function open(name, expected) {
      if (!supervisor) await page.getByRole('button', { name: 'Open navigation menu' }).click();
      const link = nav.getByRole('link', { name, exact: true });
      assert.equal(await link.getAttribute('aria-description'), expected);
      await link.click();
    }
    await open(supervisor ? 'Orders' : 'Store Orders', '2 unread updates');
    await waitForCount(1);
    const lowStockRead = page.waitForResponse(response => response.url().endsWith('/staff/activity/low_stock/read') && response.ok());
    await open('Low Stock Monitoring', '1 unread updates');
    await lowStockRead;
    await waitForCount(0);
    await page.getByRole('heading', { name: 'Low Stock Monitoring', exact: true }).waitFor();
    assert.deepEqual(acknowledged, ['products', 'orders', 'low_stock']);
    assert.deepEqual(errors, []);
    await context.close();
    console.log('PASS ' + role + ' badges, inbox preview, section acknowledgements and navigation.');
  }
} finally {
  await browser?.close();
  await server.close();
}
