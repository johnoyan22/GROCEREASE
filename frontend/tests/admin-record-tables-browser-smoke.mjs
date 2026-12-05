import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const output = fileURLToPath(new URL('../../tmp/admin-record-tables/', import.meta.url));
await mkdir(output, { recursive: true });
const server = await createServer({ logLevel: 'error', cacheDir: output + 'vite-cache', server: { host: '127.0.0.1', port: 0, hmr: false } });
await server.listen();
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
const longName = 'Zeta Supermarket and Wholesale Grocery Center – Very Long Main Branch Name';
const stores = Array.from({ length: 26 }, (_, index) => ({
  store_id: index + 1, store_name: index === 25 ? longName : `Branch ${index + 1}`, address: 'Cebu City',
  status: index === 25 ? 'inactive' : 'active', location_ready: true, latitude: 10.31, longitude: 123.89,
  subscription_status: 'paid', assigned_staff_count: 2,
}));
const workers = stores.map(store => ({ worker_id: store.store_id, full_name: `Picker/Packer ${store.store_id}`, work_type: 'picker_packer', ...store }));
const paginate = (rows, page, size) => ({
  data: rows.slice((page - 1) * size, page * size), current_page: page, per_page: size,
  total: rows.length, last_page: Math.max(1, Math.ceil(rows.length / size)),
});

let browser;
try {
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'msedge', headless: true });
  for (const width of [1366, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 768 } });
    const calls = [], errors = [];
    let fail = false;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/**', async route => {
      const url = new URL(route.request().url());
      const respond = (body, status = 200) => route.fulfill({ status, json: body });
      const q = url.searchParams.get('q')?.toLowerCase() ?? '';
      const status = url.searchParams.get('status') ?? 'all';
      const current = Number(url.searchParams.get('page')) || 1;
      calls.push(url.pathname + url.search);
      if (url.pathname === '/api/user') return respond({ id: 1, role: { slug: 'admin', name: 'Admin' }, profile: { first_name: 'QA', last_name: 'Admin' } });
      if (url.pathname === '/api/admin/stores') {
        if (fail) return respond({ message: 'Unavailable' }, 503);
        const { data, ...pagination } = paginate(stores.filter(store => store.store_name.toLowerCase().includes(q) && (status === 'all' || status === store.status)), current, 10);
        return respond({ stores: data, pagination, summary: { registered: 26, active: 25, inactive: 1 }, accounting_mode: 'test' });
      }
      if (url.pathname.endsWith('/pickup-settings')) return respond({ store: stores.at(-1), closures: [], affected_orders: [], schedule_history: [] });
      if (url.pathname === '/api/reports/stores') return respond({ stores: paginate(stores.filter(store => store.store_name.toLowerCase().includes(q)), current, 15) });
      if (url.pathname === '/api/admin/preparation-personnel') {
        const store = url.searchParams.get('store_id');
        return respond({ records: paginate(workers.filter(row => (!store || Number(store) === row.store_id) && `${row.full_name} ${row.store_name}`.toLowerCase().includes(q)), current, 15) });
      }
      if (url.pathname === '/api/admin/cashiers') return respond({ records: paginate([{
        id: 1, code: 'GE-C-QA', full_name: 'QA Cashier', store_id: 1, store_name: 'Branch 1', status: 'active', version: 1,
      }], current, 15) });
      if (url.pathname === '/api/admin/staff-store-assignments') return respond({ staff: [], stores, summary: { total: 0, supervisors: 0, inventory_workers: 0, pending: 0 }, pagination: paginate([], 1, 10) });
      errors.push('Unexpected route ' + url.pathname);
      return respond({ message: 'Unexpected fixture request' }, 500);
    });

    await page.goto(origin + '/admin/stores');
    const table = page.getByRole('table', { name: 'Store records' });
    await table.waitFor();
    assert.match(await table.getByRole('row').filter({hasText:'Branch 1'}).first().getByText('Active',{exact:true}).getAttribute('class'),/bg-green-100 text-green-900/);
    assert.deepEqual(await table.getByRole('columnheader').allTextContents(), ['Store', 'Branch / location', 'Status', 'Actions']);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const scroll = page.getByRole('region', { name: 'Store records', exact: true });
    assert.equal(await scroll.evaluate(el => el.scrollWidth > el.clientWidth), width < 600);
    const pager = page.getByRole('navigation', { name: 'stores pages' });
    await pager.getByRole('button', { name: 'Next' }).focus();
    await page.keyboard.press('Enter');
    await table.getByText('Branch 11', { exact: true }).waitFor();
    await page.getByRole('searchbox', { name: 'Search stores' }).fill('Zeta');
    const row = table.getByRole('row').filter({ hasText: longName });
    await row.waitFor();
    assert.match(await row.getByText('Inactive',{exact:true}).getAttribute('class'),/bg-gray-100 text-gray-800/);
    assert.ok(calls.some(url => url.includes('q=Zeta') && url.includes('page=1')));
    await row.getByRole('button', { name: 'View details', exact: true }).focus();
    await page.keyboard.press('Enter');
    const details = page.getByRole('dialog', { name: 'Store details' });
    await details.getByText('10.31, 123.89', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByLabel('Filter store status').selectOption('active');
    await table.getByText('No stores match your filters.').waitFor();
    fail = true;
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    const alert = page.getByRole('alert');
    await alert.getByText(/Could not load stores/).waitFor();
    fail = false;
    await alert.getByRole('button', { name: 'Retry' }).click();
    await table.getByText('No stores match your filters.').waitFor();
    await page.getByLabel('Filter store status').selectOption('all');
    await row.waitFor();
    await page.screenshot({ path: output + `stores-${width}.png`, fullPage: true });

    await page.goto(origin + '/admin/staff?personnel=preparation');
    const people = page.getByRole('table', { name: 'Picker/Packer personnel' });
    await people.waitFor();
    assert.equal(await page.getByRole('button', { name: 'Add Picker/Packer' }).count(), 0);
    await page.getByRole('navigation', { name: 'personnel pages' }).getByRole('button', { name: 'Next' }).click();
    await people.getByText('Picker/Packer 26', { exact: true }).waitFor();
    await page.getByRole('searchbox', { name: 'Search name or store' }).fill('Zeta');
    await people.getByText(longName, { exact: true }).waitFor();
    assert.ok(calls.some(url => url.startsWith('/api/admin/preparation-personnel') && url.includes('q=Zeta') && url.includes('page=1')));
    await people.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByRole('dialog', { name: 'Edit Picker/Packer' }).getByLabel('Full name').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'Cashiers', exact: true }).click();
    const cashierTable = page.getByRole('table', { name: 'Cashier personnel' });
    await cashierTable.getByText('QA Cashier').waitFor();
    assert.equal(await page.getByRole('button', { name: /Add Cashier/i }).count(), 0);
    await cashierTable.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByLabel('Reason', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS ${width}px: Admin tables, paging, search, filters, and personnel editing without Add actions.`);
  }
} finally {
  await browser?.close();
  await server.close();
}
