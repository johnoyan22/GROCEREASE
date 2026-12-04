import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const server = await createServer({
  logLevel: 'error',
  cacheDir: fileURLToPath(new URL('../../tmp/final-workflows-vite/', import.meta.url)),
  server: { host: '127.0.0.1', port: 0, hmr: false },
});
await server.listen();
const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
const store = { store_id: 8, store_name: 'QA Store', address: 'Cebu', status: 'active' };
const people = [{ id: 22, first_name: 'Test', last_name: 'Supervisor', email: 'supervisor@example.test', role: 'supervisor', approved: true, assignment: { store_id: 8, store } }];
const stores = Array.from({ length: 55 }, (_, index) => ({ ...store, store_id: index + 1, store_name: index === 54 ? 'Zeta Philippine Supermarket with a long branch name at the end of the result list' : 'Branch ' + (index + 1) }));
const meta = { total: 1, from: 1, to: 1, current_page: 1, last_page: 1 };
let browser;
try {
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'msedge', headless: true });
  for (const [role, path, width] of [
    ['admin', '/admin/staff', 1366], ['supervisor', '/supervisor/system-configuration', 390],
    ['inventory_worker', '/inventory/profile', 390], ['shopper', '/shopper/dashboard?tab=Settings', 390],
  ]) {
    const context = await browser.newContext({ viewport: { width, height: 768 }, hasTouch: width === 390 });
    await context.addCookies([{ name: 'XSRF-TOKEN', value: 'qa', url: origin }]);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    let logoutCalls = 0, assignment;
    await context.route(/\/(?:api|sanctum)\//, async route => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname;
      const send = (data, status = 200) => route.fulfill({ status, json: data });
      if (path === '/api/user') return send({ id: 5, role: { slug: role, name: role }, email: 'qa@example.test', email_verified_at: '2026-12-01', profile: { first_name: 'QA', last_name: 'Account' } });
      if (path === '/api/logout') {
        logoutCalls++;
        return logoutCalls === 1 ? send({ message: 'Temporary logout failure' }, 503) : send({ message: 'Logged out' });
      }
      if (path === '/api/staff/store') return send({ store });
      if (path.endsWith('/pickup-settings')) return send({ store, store_id: store.store_id, closures: [], affected_orders: [], schedule_history: [] });
      if (path === '/api/admin/staff-store-assignments' && request.method() === 'GET') {
        return send({ stores: [store], staff: people, summary: { total: 1, supervisors: 1, inventory_workers: 0, pending: 0 }, pagination: meta });
      }
      if (path === '/api/admin/staff/22/store-assignment' && request.method() === 'PUT') {
        assignment = request.postDataJSON();
        return send({ message: 'Assignment saved.' });
      }
      if (path === '/api/reports/stores') {
        const query = url.searchParams.get('q')?.toLowerCase() ?? '';
        const results = stores.filter(row => row.store_name.toLowerCase().includes(query));
        const current_page = Number(url.searchParams.get('page') || 1);
        return send({ stores: { data: results.slice((current_page - 1) * 10, current_page * 10), current_page, last_page: Math.max(1, Math.ceil(results.length / 10)) } });
      }
      if (path === '/api/shopper/push-subscription') return send({ public_key: null, enabled: false });
      if (path === '/api/shopper/stores') return send({ stores: [] });
      if (path === '/api/dashboard/summary') return send({ role });
      return send({});
    });
    await page.goto(origin + path);
    if (role === 'admin') {
      await page.getByRole('button', { name: /Transfer store for/ }).click();
      await page.getByRole('button', { name: /New store/ }).click();
      const picker = page.getByRole('dialog', { name: 'New store', exact: true });
      for (let current = 1; current < 6; current++) {
        await picker.getByText('Page ' + current + ' of 6', { exact: true }).waitFor();
        await picker.getByRole('button', { name: 'Next', exact: true }).click();
      }
      await picker.getByRole('button', { name: /^Zeta Philippine/ }).waitFor();
      await picker.getByRole('searchbox').press('End');
      await picker.getByRole('searchbox').press('ArrowUp');
      await page.keyboard.press('Enter');
      await page.getByText(/Transfer from QA Store to Zeta Philippine/).waitFor();
      await page.getByRole('button', { name: 'Transfer to store', exact: true }).click();
      await page.getByText('Assignment saved.', { exact: true }).waitFor();
      assert.deepEqual(assignment, { store_id: 55 });
      console.log('PASS desktop keyboard selection and save from page 6 of 55 stores.');
    }

    if (width === 390) await page.getByRole('button', {
      name: { shopper: 'Open Shopper menu', supervisor: 'Open navigation', inventory_worker: 'Open navigation menu' }[role], exact: true,
    }).tap();
    const trigger = page.getByRole('button', { name: 'Logout', exact: true }).filter({ visible: true });
    await trigger.click();
    const confirmation = page.getByRole('dialog', { name: 'Are you sure you want to log out?', exact: true });
    await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.ok(page.url().endsWith(path));
    await trigger.click();
    await page.keyboard.press('Escape');
    await confirmation.waitFor({ state: 'hidden' });
    assert.equal(logoutCalls, 0);
    await trigger.click();
    await confirmation.getByRole('button', { name: 'Yes, log out', exact: true }).click();
    await confirmation.getByRole('alert').getByText('Temporary logout failure', { exact: true }).waitFor();
    await confirmation.getByRole('button', { name: 'Yes, log out', exact: true }).click();
    await page.waitForURL('**/login');
    assert.equal(logoutCalls, 2);
    console.log('PASS ' + role + ' logout Cancel, Escape, inline failure and confirmation.');

    if (role === 'shopper') {
      await page.goto(origin + path);
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      const cached = await page.evaluate(async () => {
        const cache = await caches.open('grocerease-shopper-offline-v1');
        return (await cache.keys()).map(request => new URL(request.url).pathname).sort();
      });
      assert.deepEqual(cached, ['/shopper-icon-192.png', '/shopper-offline.html']);
      await context.setOffline(true);
      await page.goto(origin + '/shopper/dashboard?tab=Orders&order=21');
      await page.getByRole('heading', { name: 'GrocerEase is offline' }).waitFor();
      console.log('PASS shopper offline fallback and public-only cache contents.');
    }
    await context.close();
  }

  const orderId = 9;
  const lineId = 3;
  const order = {
    order_id: orderId, store_id: 8, store_name: store.store_name, store_address: store.address,
    order_reference: 'GE-ORD-00000009', shopper_name: 'QA Shopper', status: 'preparing',
    payment_method: 'cash_on_pickup', payment_status: 'unpaid', claim_status: 'awaiting_preparation',
    reservation_status: 'active', subtotal_centavos: 13400, service_fee_centavos: 0, total_centavos: 13400,
    created_at: '2032-01-01T00:00:00Z', pickup_window_start_at: '2032-01-02T02:00:00Z', pickup_window_end_at: '2032-01-02T03:00:00Z',
    items: [{ order_item_id: lineId, store_inventory_id: 7, product_name: 'Original rice', size: '1 kg', quantity: 2, prepared_qty: 0,
      unit_price_centavos: 6700, line_total_centavos: 13400, picking_batches: [] }],
    history: [], pickup: {}, single_preparer: true, assignments: [{ assignment_id: 1, status: 'assigned', role_schema_version: 1, task_type: 'picking_packing' }],
    preparation_roles: { active: [{ role: 'picking', worker_name: 'QA picker' }], verified: [] }, operations: {},
  };
  const contexts = {};
  for (const role of ['supervisor', 'shopper']) {
    const context = await browser.newContext({ viewport: { width: role === 'shopper' ? 390 : 1366, height: 768 } });
    contexts[role] = context;
    await context.addCookies([{ name: 'XSRF-TOKEN', value: 'qa', url: origin }]);
    await context.route(/\/(?:api|sanctum)\//, async route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const send = data => route.fulfill({ json: data });
      if (path === '/api/user') return send({ id: role === 'shopper' ? 5 : 6, role: { slug: role, name: role }, email_verified_at: '2026-12-01', profile: { first_name: 'QA', last_name: role } });
      if (path === '/api/staff/store') return send({ store });
      if (path === '/api/supervisor/order-queue') return send({ store, orders: [order], pagination: meta });
      if (path === '/api/supervisor/order-queue/9') return send({ store, order });
      if (path.endsWith('/substitutes')) return send({ data: [{ id: 11, name: 'Replacement rice', size: '500 g' }], current_page: 1, last_page: 1 });
      if (path.endsWith('/shortage')) {
        assert.deepEqual(request.postDataJSON(), { quantity: 1, replacement_inventory_id: 11 });
        order.items[0].shortage = { quantity: 1, status: 'proposed', replacement_name: 'Replacement rice', replacement_size: '500 g', replacement_unit: 'pack' };
        order.needs_shortage_resolution = true;
        return send({ order, message: 'Substitute offered to the shopper.' });
      }
      if (path.endsWith('/substitution')) {
        assert.deepEqual(request.postDataJSON(), { decision: 'accepted' });
        order.items[0].shortage.status = 'accepted';
        order.needs_shortage_resolution = false;
        return send({ order, message: 'Substitute accepted.' });
      }
      if (path === '/api/shopper/orders') return send({ orders: [order], server_time: order.created_at });
      if (path === '/api/shopper/cop-status') return send({ cop: { allowed: true } });
      if (path === '/api/shopper/stores') return send({ stores: [] });
      return send({});
    });
  }
  const shopper = await contexts.shopper.newPage(), supervisor = await contexts.supervisor.newPage();
  await shopper.goto(origin + '/shopper/dashboard?tab=Orders&order=9');
  await shopper.getByRole('article', { name: order.order_reference }).waitFor();
  await shopper.getByRole('searchbox', { name: 'Search orders' }).fill('QA Store');
  await supervisor.goto(origin + '/supervisor/orders?order=9');
  await supervisor.getByRole('button', { name: 'Item unavailable', exact: true }).click();
  await supervisor.getByRole('button', { name: /Propose a substitute/ }).click();
  await supervisor.getByRole('button', { name: 'Replacement rice 500 g', exact: true }).click();
  await supervisor.getByRole('button', { name: 'Offer Replacement rice 500 g', exact: true }).click();
  await supervisor.getByText('Awaiting shopper decision.', { exact: false }).waitFor();
  await shopper.evaluate(() => window.dispatchEvent(new Event('focus')));
  await shopper.getByText('Your total stays the same.', { exact: true }).waitFor();
  assert.equal(await shopper.getByRole('searchbox', { name: 'Search orders' }).inputValue(), 'QA Store');
  await shopper.getByRole('button', { name: 'Accept', exact: true }).click();
  await shopper.getByText('Substitute accepted.', { exact: true }).waitFor();
  await supervisor.evaluate(() => window.dispatchEvent(new Event('focus')));
  await supervisor.getByText('Accepted replacement', { exact: true }).waitFor();
  console.log('PASS two isolated browser sessions see the substitution offer and acceptance on refresh, with shopper search preserved.');
  await Promise.all(Object.values(contexts).map(context => context.close()));
} finally {
  await browser?.close();
  await server.close();
}
