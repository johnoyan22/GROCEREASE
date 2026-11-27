// Production receiving, approval, batch details and Reports components; isolated HTTP fixtures.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
const output = fileURLToPath(new URL('../../tmp/daily-sales-browser/', import.meta.url)); await mkdir(output, { recursive: true });
const entry = '/__daily-sales-ui.js';
const server = await createServer({ logLevel: 'error', cacheDir: output+'vite-cache', server: { host: '127.0.0.1', port: 0, hmr: false }, plugins: [{
  name: 'daily-sales-fixture', resolveId(id) { if (id === entry) return '\0daily-sales-fixture'; },
  load(id) {
    if (id !== '\0daily-sales-fixture') return;
    return "import React,{useState}from'react';import{createRoot}from'react-dom/client';import'/src/index.css';import Receive from'/src/components/inventory/stock-management/StockReceiptModal.jsx';import Receipts from'/src/components/inventory/stock-management/StockReceipts.jsx';import Details from'/src/components/inventory/product-management/ProductDetailsModal.jsx';import Reports from'/src/components/reports/ReportsWorkspace.jsx';const q=new URLSearchParams(location.search),scene=q.get('scene'),role=q.get('role')||'supervisor';const product={store_inventory_id:7,store_id:1,product_name:'Costed bottles',sku:'COST-QA',selling_unit:'bottle',selling_price:'30.00',hard_stock_qty:4,available_stock:4,soft_stock_qty:0};function Fixture(){const[notice,setNotice]=useState('');return React.createElement('main',{className:'mx-auto max-w-6xl p-4'},notice&&React.createElement('p',{role:'status'},notice),scene==='receiving'?React.createElement(Receive,{products:[product],onClose:()=>{},onSaved:setNotice}):scene==='approval'?React.createElement(Receipts,{supervisor:true,receipts:[{...product,id:1,quantity:2,description:'Supplier delivery',received_date:'2026-11-24',expiry_date:'2027-01-01',created_at:'2026-11-24T01:00:00Z',requested_by_user_id:4,status:'pending',unit_purchase_cost_centavos:2000}],onSaved:setNotice,onFailure:()=>{}}):scene==='cost'?React.createElement(Details,{product,supervisor:true,onClose:()=>{},onSaved:setNotice}):React.createElement(Reports,{role,initialType:'daily_sales'}));}createRoot(document.getElementById('root')).render(React.createElement(Fixture));";
  },
  configureServer(vite) {
    vite.middlewares.use(async (req, res, next) => {
      if (!req.url?.startsWith('/__daily-sales-ui?')) return next();
      res.setHeader('Content-Type', 'text/html');
      res.end(await vite.transformIndexHtml('/__daily-sales-ui', '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"/></head><body><div id="root"></div><script type="module" src="'+entry+'"></script></body></html>'));
    });
  },
}] });
await server.listen(); const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
const paged = (data, current = 1, last = 1) => ({ data, current_page: current, last_page: last });
const batch = { id: 3, reference: 'GE-B-QA', batch_no: 'B-000003', quantity_received: 2, remaining_quantity: 2, received_date: '2026-11-24', expiry_date: '2027-01-01', status: 'active', unit_purchase_cost_centavos: 2000, cost_version: 1 };
let browser;
try {
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'msedge', headless: true });
  for (const width of [1440, 390]) for (const scene of ['receiving', 'approval', 'cost', 'report-supervisor', 'report-admin']) {
    const context = await browser.newContext({ viewport: { width, height: 950 }, timezoneId: 'America/Los_Angeles', acceptDownloads: true });
    await context.addCookies([{ name: 'XSRF-TOKEN', value: 'qa', url: origin }]);
    await context.route('**/sanctum/csrf-cookie', route => route.fulfill({ status: 204 }));
    const writes = [], errors = []; let uncertain = true, currentBatch = { ...batch }, savedReport, failReport = true;
    const reportId = 'a'.repeat(64);
    await context.route('**/api/**', async route => {
      const request = route.request(), url = new URL(request.url()), path = url.pathname;
      const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
      if (request.method() !== 'GET') {
        const body = request.postDataJSON(); writes.push({ path, body });
        if (path.endsWith('/stock-receipts')) {
          assert.equal(body.unit_purchase_cost, '20.00'); assert.equal(body.actor_id, undefined);
          if (uncertain) { uncertain = false; return route.abort('failed'); } return json({ message: 'Stock submitted for approval', receipt: { id: 1 } });
        }
        if (path.endsWith('/decision')) return json({ message: 'Addition approved with recorded cost' });
        if (path.endsWith('/cost')) {
          if (uncertain) { uncertain = false; currentBatch = { ...currentBatch, unit_purchase_cost_centavos: 2400, cost_version: 2 }; return route.abort('failed'); }
          return json({ message: 'Cost saved for future handovers', batch: currentBatch });
        }
        if (path === '/api/reports') {
          if (failReport) { failReport = false; return json({ message: 'Temporary sales source unavailable' }, 503); }
          const withProfit = body.include_profit === true;
          const rows = Array.from({ length: 30 }, (_, i) => ({ date: '2026-11-23', store: 'STORE-DAY-'+(i+1), orders: 1, merchandise: 12000, ...(withProfit ? { cost: i === 0 ? 4000 : 8800, profit: i === 0 ? null : 3200, coverage: i === 0 ? 'Incomplete (0/1 lines)' : 'Complete (1/1 lines)', fees: 0 } : {}) }));
          savedReport = { id: reportId, title: 'Sales', type: 'daily_sales', filters: body, store_label: body.store_id ? 'Selected store' : scene.endsWith('admin') ? 'All authorized stores' : 'Assigned store', generated_by: 'QA Staff', role: scene.endsWith('admin') ? 'admin' : 'supervisor', generated_at: new Date().toISOString(), expires_at: new Date(Date.now()+600000).toISOString(),
            metrics: withProfit ? [{ label: 'Merchandise sales', value: 360000, format: 'money' }, { label: 'Recorded COGS (known)', value: 259200, format: 'money' }, { label: 'Estimated gross profit', value: null, format: 'money' }, { label: 'Cost coverage', value: '29/30 completed lines', format: 'text' }] : [{ label: 'Completed orders', value: 30, format: 'number' }, { label: 'Total sales', value: 360000, format: 'money' }],
            sections: [{ key: 'daily_sales', title: 'Sales by date', columns: Object.keys(rows[0]).map(key => ({ key, label: key, format: ['merchandise','cost','profit','fees'].includes(key) ? 'money' : 'text' })), rows, row_count: 30, page: 1, last_page: 2 }], notes: ['Verified physical handover date (PH). Platform charges excluded.'] };
          return json({ report: { ...savedReport, sections: [{ ...savedReport.sections[0], rows: rows.slice(0,25) }] } }, 201);
        }
      }
      if (path.endsWith('/batches')) return json({ store: { store_id: 1 }, store_inventory_id: 7, batches: [currentBatch], pagination: { current_page: 1, last_page: 1, per_page: 5, total: 1, from: 1, to: 1 } });
      if (path.endsWith('/cost')) return json({ batch: currentBatch, history: paged([{ version: 1, previous_cost_centavos: null, unit_purchase_cost_centavos: 2000, actor_id: 2, reason: 'Approved receipt', created_at: '2026-11-24 01:00:00' }]) });
      if (path.endsWith('/options')) return json({ types: [{ id: 'daily_sales', label: 'Sales', period: true }], from: '2026-11-01', until: '2026-11-24', stores: [], store: scene.endsWith('admin') ? null : { store_id: 1, store_name: 'Assigned store' } });
      if (path === '/api/reports/stores') {
        const page = Number(url.searchParams.get('page') || 1);
        return json({ stores: paged([{ store_id: page === 1 ? 1 : 70, store_name: page === 1 ? 'First store' : 'Store beyond first page' }], page, 2) });
      }
      if (path.endsWith('/pdf')) return route.fulfill({ status: 200, contentType: 'application/pdf', headers: { 'Content-Disposition': 'attachment; filename="GrocerEase-daily_sales-2026-11-24.pdf"' }, body: '%PDF-1.7 browser fixture only' });
      if (path.endsWith('/'+reportId)) return json({ report: { ...savedReport, sections: [{ ...savedReport.sections[0], rows: savedReport.sections[0].rows.slice(25), page: 2 }] } });
      return json({ message: 'Unknown fixture endpoint '+path }, 404);
    });
    const page = await context.newPage(); await page.clock.setFixedTime(new Date('2026-11-24T02:00:00Z')); page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin+'/__daily-sales-ui?scene='+scene+'&role='+(scene.endsWith('admin') ? 'admin' : 'supervisor'));
    if (scene === 'receiving') {
      await page.getByLabel('Product', { exact: true }).selectOption('7');
      await page.getByLabel(/Quantity to Add/).fill('2'); await page.getByLabel('Description', { exact: true }).fill('Supplier delivery');
      await page.getByLabel('Unit purchase cost (PHP)', { exact: true }).fill('20.00');
      await page.getByRole('button', { name: 'Submit for Approval', exact: true }).click(); await page.getByRole('alert').waitFor();
      assert.equal(await page.getByLabel('Unit purchase cost (PHP)', { exact: true }).isDisabled(), true);
      await page.getByRole('button', { name: 'Submit for Approval', exact: true }).click(); await page.getByText('Stock submitted for approval', { exact: true }).waitFor();
      assert.deepEqual(writes[0].body, writes[1].body);
    } else if (scene === 'approval') {
      await page.getByText(/Unit purchase cost:.*20.00/).waitFor();
      await page.getByRole('button', { name: /Approve addition/ }).click(); await page.getByText('Addition approved with recorded cost', { exact: true }).waitFor();
      assert.deepEqual(writes[0].body, { decision: 'approved', decision_note: '' });
    } else if (scene === 'cost') {
      await page.getByText('Batch details', { exact: true }).click(); await page.getByRole('button', { name: 'Record / Correct cost', exact: true }).click();
      await page.getByLabel('Correct unit cost 3', { exact: true }).fill('24.00'); await page.getByLabel('Cost correction reason 3', { exact: true }).fill('Reviewed supplier receipt');
      await page.getByRole('button', { name: 'Save batch cost', exact: true }).click(); await page.getByRole('button', { name: 'Retry same cost change', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Retry same cost change', exact: true }).click(); await page.getByText('Cost saved for future handovers', { exact: true }).waitFor(); assert.deepEqual(writes[0].body, writes[1].body);
      assert.equal(writes[0].body.unit_purchase_cost, '24.00'); assert.equal(writes[0].body.expected_cost_version, 1);
    } else {
      assert.equal(await page.getByLabel('Report payment mode', { exact: true }).count(), 0);
      await page.getByRole('button', { name: 'Yesterday', exact: true }).click();
      assert.equal(await page.getByLabel('Report from date').inputValue(), '2026-11-23');
      if (scene.endsWith('admin')) { await page.getByRole('button', { name: 'Next stores', exact: true }).click(); await page.getByLabel('Report store', { exact: true }).selectOption('70'); }
      else { assert.equal(await page.getByLabel('Report store').count(), 0); await page.getByText('Assigned store', { exact: true }).waitFor(); }
      await page.getByRole('button', { name: 'Generate Report', exact: true }).click(); await page.getByRole('alert').waitFor();
      await page.getByRole('button', { name: 'Generate Report', exact: true }).click(); await page.getByText('STORE-DAY-1', { exact: true }).waitFor();
      const generated = page.locator('section[aria-label="Generated report"]');
      assert.equal(writes.at(-1).body.include_profit, false); assert.equal(await generated.locator('thead th').count(), 4);
      await generated.getByRole('heading', { name: 'Sales', exact: true }).waitFor();
      assert.equal(/Actual|Sandbox|Test mode/.test(await generated.innerText()), false);
      assert.equal((await generated.innerText()).includes('Estimated gross profit'), false);
      await page.screenshot({ path: output+'simple-'+scene+'-'+width+'.png', fullPage: true });
      await page.getByLabel('Include costs and estimated gross profit', { exact: true }).check();
      assert.equal(await page.getByRole('button', { name: 'Export PDF', exact: true }).isDisabled(), true);
      await page.getByRole('button', { name: 'Generate Report', exact: true }).click(); await page.getByText('Unavailable', { exact: true }).first().waitFor();
      assert.equal(writes.at(-1).body.include_profit, true); assert.equal(await generated.locator('thead th').count(), 8);
      assert.ok((await page.locator('body').innerText()).includes('Unavailable')); assert.equal(writes.at(-1).body.mode, undefined);
      await page.getByRole('button', { name: 'Next Sales by date page', exact: true }).click(); await page.getByText('STORE-DAY-30', { exact: true }).waitFor();
      const downloadPromise = page.waitForEvent('download'); await page.getByRole('button', { name: 'Export PDF', exact: true }).click(); const download = await downloadPromise; assert.ok(download.suggestedFilename().endsWith('.pdf'));
      await page.getByRole('button', { name: 'Today', exact: true }).click(); assert.equal(await page.getByLabel('Report from date').inputValue(), '2026-11-24'); assert.equal(await page.getByRole('button', { name: 'Export PDF', exact: true }).isDisabled(), true);
    }
    await page.screenshot({ path: output+scene+'-'+width+'.png', fullPage: true }); assert.deepEqual(errors, []);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth+1), true);
    console.log('PASS: '+scene+' production components, exact cost/unknown states, safe retry or scoped report flow at '+width+'px.');
    await context.close();
  }
} finally { await browser?.close(); await server.close(); }
