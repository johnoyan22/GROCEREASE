import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const types = [
  { id: 'financial', label: 'Platform Financial Report', period: true, store_scope: 'optional' },
  { id: 'subscriptions', label: 'Subscription Report', period: true, store_scope: 'optional' },
  { id: 'registered_stores', label: 'Registered Stores', period: false, store_scope: 'platform' },
  { id: 'user_accounts', label: 'User Accounts', period: true, store_scope: 'platform' },
  { id: 'worker_incentives', label: 'Worker Incentive Summary', period: true, store_scope: 'required' },
  { id: 'cop', label: 'COP Summary', period: true, store_scope: 'optional' },
];
const stores = Array.from({ length: 22 }, (_, index) => ({
  store_id: index + 1, store_name: `QA Supermarket ${index + 1}`, address: index === 21 ? 'Cebu Zeta' : 'Metro Cebu', status: 'active',
}));
const policies = {
  terms_version: 'qa-terms-v2', privacy_version: 'qa-privacy-v3', privacy_contact: 'privacy@example.test',
  cop: { enabled: true, maximum_centavos: 123456, temporary_threshold: 3, temporary_days: 14, permanent_threshold: 5 },
};
const server = await createServer({
  logLevel: 'error', cacheDir: fileURLToPath(new URL('../../tmp/defense-dec04-vite/', import.meta.url)),
  server: { host: '127.0.0.1', port: 0, hmr: false },
});
await server.listen();
const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
let browser;
try {
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'msedge', headless: true });
  for (const width of [1366, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 768 } });
    await context.addCookies([{ name: 'XSRF-TOKEN', value: 'qa', url: origin }]);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const generated = [];
    const registrations = [];
    let signedIn = true;
    let policyUnavailable = true;
    await context.route(/\/(?:api|sanctum)\//, route => {
      const request = route.request();
      const url = new URL(request.url());
      const send = (json, status = 200) => route.fulfill({ json, status });
      switch (url.pathname) {
        case '/api/user':
          return signedIn ? send({ id: 2, role: { slug: 'admin', name: 'Admin' }, email_verified_at: '2026-12-01' }) : send({}, 401);
        case '/api/admin/stores': {
          const query = url.searchParams.get('q')?.toLowerCase() ?? '';
          const current = Number(url.searchParams.get('page') || 1);
          const filtered = stores.filter(store => `${store.store_name} ${store.address}`.toLowerCase().includes(query));
          return send({ stores: filtered.slice((current - 1) * 20, current * 20), summary: { total: stores.length },
            pagination: { total: filtered.length, current_page: current, per_page: 20, last_page: Math.max(1, Math.ceil(filtered.length / 20)) } });
        }
        case '/api/reports/options':
          return send({ types, from: '2026-12-01', until: '2026-12-04', accounting_context: 'demo', accounting_mode: 'test' });
        case '/api/reports': {
          const input = request.postDataJSON();
          generated.push(input);
          return send({ report: { id: 'qa-snapshot', title: 'Fixture snapshot', expires_at: new Date(Date.now() + 60000).toISOString(),
            generated_at: '2026-12-04T00:00:00Z', generated_by: 'QA Admin', role: 'admin',
            store_label: input.store_id ? 'QA Supermarket 22' : 'All registered stores', filters: input, metrics: [], sections: [], notes: [] } }, 201);
        }
        case '/api/reports/qa-snapshot/pdf':
          return route.fulfill({ body: '%PDF-1.4\n', headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="qa-report.pdf"' } });
        case '/api/reports/qa-snapshot/csv':
          return route.fulfill({ body: 'type,store\nfinancial,22\n', headers: { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="qa-report.csv"' } });
        case '/api/public/registration-policies':
          return policyUnavailable ? send({ message: 'Temporary policy failure' }, 503) : send(policies);
        case '/api/register':
          registrations.push(request.postDataJSON());
          return send({ user: { email: 'shopper@example.test' }, verification_email_sent: true }, 201);
        default:
          return send({});
      }
    });

    await page.goto(origin + '/admin/reports');
    await page.getByRole('table', { name: 'Registered supermarkets' }).waitFor();
    await page.getByText(/Page 1 of 2/).waitFor();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByText(/Page 2 of 2/).waitFor();
    await page.getByRole('searchbox', { name: 'Search supermarkets' }).fill('Zeta');
    await page.getByText(/Page 1 of 1/).waitFor();
    assert.equal(await page.getByRole('button', { name: /^Generate Report for/ }).count(), 1);
    const storeAction = page.getByRole('button', { name: 'Generate Report for QA Supermarket 22 (store 22)' });
    await storeAction.click();
    const storeDialog = page.getByRole('dialog', { name: 'Generate Report', exact: true });
    const storeSelect = storeDialog.getByRole('combobox', { name: 'Report type' });
    await storeSelect.waitFor();
    const choices = async select => select.locator('option').evaluateAll(options => options.map(option => option.value));
    assert.deepEqual(await choices(storeSelect), ['financial', 'subscriptions', 'worker_incentives', 'cop']);
    assert.deepEqual(generated, []);
    await storeSelect.selectOption('worker_incentives');
    await storeDialog.getByRole('combobox', { name: 'Worker status filter' }).waitFor();
    await storeSelect.selectOption('financial');
    await storeDialog.getByRole('button', { name: 'Generate Report', exact: true }).click();
    await storeDialog.getByRole('region', { name: 'Generated report' }).waitFor();
    assert.equal(generated.at(-1).store_id, 22);
    for (const format of ['PDF', 'CSV']) {
      const downloaded = page.waitForEvent('download');
      await storeDialog.getByRole('button', { name: `Export ${format}` }).click();
      assert.equal((await downloaded).suggestedFilename(), `qa-report.${format.toLowerCase()}`);
    }
    await page.keyboard.press('Escape');
    await storeDialog.waitFor({ state: 'hidden' });
    assert.equal(await storeAction.evaluate(button => document.activeElement === button), true);
    await page.getByRole('searchbox', { name: 'Search supermarkets' }).fill('no matching branch');
    await page.getByText('No supermarkets match your search.').waitFor();
    await page.getByRole('button', { name: 'General Reports', exact: true }).click();
    const general = page.getByRole('dialog', { name: 'General Reports' });
    const generalSelect = general.getByRole('combobox', { name: 'Report type' });
    await generalSelect.waitFor();
    assert.deepEqual(await choices(generalSelect), ['financial', 'subscriptions', 'registered_stores', 'user_accounts', 'cop']);
    await generalSelect.selectOption('registered_stores');
    assert.equal(await general.getByLabel('Report from date').count(), 0);
    await general.getByRole('button', { name: 'Generate Report', exact: true }).click();
    await general.getByRole('region', { name: 'Generated report' }).waitFor();
    assert.equal(generated.at(-1).type, 'registered_stores');
    assert.equal(Object.hasOwn(generated.at(-1), 'store_id'), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    console.log(`PASS ${width}px Admin reports table, scopes, filters, keyboard focus, and PDF/CSV downloads.`);

    signedIn = false;
    await page.goto(origin + '/register');
    await page.getByText('Temporary policy failure', { exact: false }).waitFor();
    const create = page.getByRole('button', { name: 'Create Account', exact: true });
    assert.equal(await create.isEnabled(), false);
    policyUnavailable = false;
    await page.getByRole('button', { name: 'Retry policies' }).click();
    await page.getByRole('status').filter({ hasText: 'Loading current registration policies' }).waitFor({ state: 'hidden' });
    const agreement = page.getByRole('checkbox', { name: /I agree to the Terms/ });
    assert.equal(await agreement.isChecked(), false);
    const termsButton = page.getByRole('button', { name: 'Terms of Service', exact: true });
    await termsButton.click();
    const terms = page.getByRole('dialog', { name: 'Terms of Service' });
    await terms.getByText('₱1,234.56', { exact: true }).waitFor();
    await terms.getByText(/3 qualifying no-shows.*14 days.*At 5/).waitFor();
    assert.equal(await terms.evaluate(dialog => dialog.scrollTop), 0);
    await page.keyboard.press('Escape');
    await terms.waitFor({ state: 'hidden' });
    assert.equal(await termsButton.evaluate(button => document.activeElement === button), true);
    await page.getByRole('button', { name: 'Privacy Policy', exact: true }).click();
    const privacy = page.getByRole('dialog', { name: 'Privacy Policy' });
    await privacy.getByText('privacy@example.test', { exact: true }).waitFor({ state: 'attached' });
    await privacy.getByRole('button', { name: 'Close', exact: true }).click();
    assert.equal(await agreement.isChecked(), false);
    for (const [field, value] of Object.entries({
      '#firstName': 'QA', '#lastName': 'Shopper', '#register-email': 'shopper@example.test',
      '#register-phoneNumber': '09900000002', '#register-password': 'ExamplePass123!', '#register-confirmPassword': 'ExamplePass123!',
    })) await page.locator(field).fill(value);
    await create.click();
    assert.deepEqual(registrations, []);
    await agreement.check();
    await create.click();
    await page.waitForURL('**/verify-email');
    assert.equal(registrations.length, 1);
    assert.equal(registrations[0].agree_to_terms, true);
    assert.equal(registrations[0].terms_version, policies.terms_version);
    assert.equal(registrations[0].privacy_version, policies.privacy_version);
    assert.equal(Object.hasOwn(registrations[0], 'terms_accepted_at'), false);
    console.log(`PASS ${width}px registration policy retry, live policy display, dialog focus, and explicit agreement.`);
    await context.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
