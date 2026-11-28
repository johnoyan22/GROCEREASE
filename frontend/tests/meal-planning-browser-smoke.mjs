// Actual Shopper workspace and cart hook; controlled HTTP fixtures, no Gemini or working data.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const output = fileURLToPath(new URL('../../tmp/meal-planning-browser/', import.meta.url));
await mkdir(output, { recursive: true });
const server = await createServer({ logLevel: 'error', cacheDir: output + 'vite-cache', server: { host: '127.0.0.1', port: 0, hmr: false } });
await server.listen();
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
const stores = [{ store_id: 1, store_name: 'Super Metro', address: 'Selected fixture store' }, { store_id: 2, store_name: 'Other Store', address: 'Other fixture address' }];
const products = [
  { store_inventory_id: 7, product_name: 'Fixture Rice', selling_price: '67.00', size: '1 kg' },
  { store_inventory_id: 8, product_name: 'Royal Spaghetti', selling_price: '65.00', size: '400 g' },
  { store_inventory_id: 9, product_name: 'Century Tuna', selling_price: '45.00', size: '155 g' },
  { store_inventory_id: 10, product_name: 'Chicken Breast Fillet', selling_price: '240.00', size: '1 kg' },
].map(p => ({ ...p, name: p.product_name, store_id: 1, product_id: p.store_inventory_id, category: 'Groceries', sku: 'FIX-' + p.store_inventory_id, selling_unit: 'pack', stock_version: 1, available_stock: 20, max_per_order: 10 }));
const mealItems = products.slice(1, 3).map((p, i) => ({ ...p, ingredient: i ? 'tuna' : 'pasta', quantity: i ? 3 : 2, used_grams: i ? 375 : 500, purchased_grams: i ? 465 : 800, line_total: i ? 135 : 130 }));
function answer(photo = false) {
  return { store_id: 1, meta: { enabled: true, understanding: photo ? 'gemini-image' : 'keyword', source: 'partial_plan', quantity_policy: 'Whole packages estimated from a recipe template.' }, data: {
    intent: { composition: { adults: 3, children: 2 } }, parsed: { headcount: 5, budget: 500 }, items: mealItems, total: 265, detected: photo ? ['Spaghetti'] : [], needs_confirmation: photo,
    clarification: photo ? 'Please confirm the dish or product/package shown in the photo.' : null,
    plan: { kind: 'partial', answer: 'For 5 people, I suggest tuna tomato pasta. This is a partial suggestion.', meal: 'dinner', servings_estimate: 5, limitations: ['Tomato sauce is missing from the selected store.'], assumptions: ['One estimated portion per diner.'], allergen_note: 'Allergen information is unknown.', nutrition_note: 'Protein grams are not verified.', subtotal_centavos: 26500, service_fee_centavos: 0, checkout_estimate_centavos: 26500, remaining_budget_centavos: 23500, fee_note: 'Checkout rechecks prices, stock and fees.', optional_ingredients: ['Seasonings'], preparation: 'Cook pasta according to its package.' },
    other_store_options: [{ store_inventory_id: 20, store_id: 2, store_name: 'Other Store', address: 'Other fixture address', product_name: 'UFC Tomato Sauce', size: '200 g', selling_price: '25.00' }],
  } };
}
let browser;
try {
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'msedge', headless: true });
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 950 } });
    await context.addCookies([{ name: 'XSRF-TOKEN', value: 'qa', url: origin }]);
    await context.addInitScript(() => sessionStorage.setItem('grocerease-cart-5', JSON.stringify({ store_id: 1, items: [{ store_inventory_id: 7, quantity: 1 }] })));
    const writes = [], errors = [];
    let stale = false;
    await context.route(/\/(?:api|sanctum)\//, async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (req.method() === 'OPTIONS' || path.endsWith('/csrf-cookie')) return json({});
      if (req.method() !== 'GET') {
        writes.push({ path, method: req.method(), body: path.endsWith('/image') ? null : req.postDataJSON() });
        if (path.endsWith('/cart-check')) return stale ? json({ message: 'This recommendation changed. Refresh and review.' }, 409) : json({ store_id: 1, product: products.find(p => path.includes('/items/' + p.store_inventory_id + '/')) });
        if (path.endsWith('/ask')) {
          const response=answer();
          if(req.postDataJSON().query==='Restriction clarification'){
            response.data.items=[];response.data.total=0;response.data.other_store_options=[];
            Object.assign(response.data.plan,{kind:'clarification',fits_all:false,answer:'Which ingredients should I exclude, and which are allowed? Please state the updated restrictions.'});
          }
          if(req.postDataJSON().query==='Chicken substitution'){
            response.data.items=[{...products[3],ingredient:'chicken',quantity:1,used_grams:1000,purchased_grams:1000,line_total:240}];
            response.data.total=240;response.data.other_store_options=[];
            Object.assign(response.data.plan,{kind:'complete',fits_all:true,answer:'For 4 people, I suggest tomato chicken. Using chicken breast fillet instead of drumsticks.',servings_estimate:4,limitations:[],subtotal_centavos:24000,checkout_estimate_centavos:24000,remaining_budget_centavos:26000});
          }
          if(req.postDataJSON().query==='Pantry only'){
            response.data.items=[];response.data.total=0;response.data.other_store_options=[];
            Object.assign(response.data.plan,{kind:'complete',answer:'Your meal uses the amounts you said you have at home.',subtotal_centavos:0,service_fee_centavos:0,checkout_estimate_centavos:0,remaining_budget_centavos:50000,limitations:[]});
          }
          return json(response);
        }
        if (path.endsWith('/image')) return json(answer(true));
        if (path.endsWith('/context') || path.endsWith('/selected-store')) return json({});
        return json({ message: 'Unexpected mutation: ' + path }, 500);
      }
      if (path.endsWith('/deployment-context')) return json({});
      if (path === '/api/user') return json({ id: 5, email: 'fixture@example.test', email_verified_at: '2026-11-27', role: { slug: 'shopper' }, profile: { first_name: 'Fixture', last_name: 'Shopper' } });
      if (path.endsWith('/dashboard/summary')) return json({ role: 'shopper', unread_notifications: 0, active_orders: 0, recent_active_orders: [] });
      if (path === '/api/shopper/stores') return json({ stores });
      if (path.endsWith('/products')) { const id = path.includes('/stores/2/') ? 2 : 1; return json({ store: stores[id - 1], products: id === 1 ? products : [] }); }
      if (path.endsWith('/ai-recommendations')) return json({ store_id: 1, data: [], meta: { enabled: true } });
      return json({ message: 'Unexpected fixture read: ' + path }, 404);
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(origin + '/shopper/dashboard');
    await page.getByRole('heading', { name: 'Welcome, Shopper!', exact: true }).waitFor();
    if (width < 1024) {
      await page.getByRole('button', { name: 'Open Shopper menu', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'AI Recommendations', exact: true }).click();
    } else await page.getByRole('navigation', { name: 'Shopper navigation', exact: true }).getByRole('button', { name: 'AI Recommendations', exact: true }).click();
    const query = page.getByRole('textbox', { name: 'What are you looking for today?' });
    await query.fill('Tuna pasta dinner for 5 under 500');
    await page.getByRole('button', { name: 'Get recommendations', exact: true }).click();
    await page.getByText(/For 5 people, I suggest tuna/).waitFor();
    assert.equal(await page.getByText('Grocery subtotal:', { exact: false }).count(), 1);
    assert.equal(await page.getByText('Estimated checkout total:', { exact: false }).count(), 1);
    assert.equal(writes.filter(w => w.path.endsWith('/cart-check')).length, 0);
    await page.getByRole('button', { name: 'Add to Cart', exact: true }).first().click();
    await page.getByText('Royal Spaghetti added to your cart.', { exact: true }).waitFor();
    assert.equal(writes.find(w => w.path.endsWith('/cart-check')).body.quantity, 2);
    let cart = await page.evaluate(() => JSON.parse(sessionStorage.getItem('grocerease-cart-5')));
    assert.deepEqual(cart.items, [{ store_inventory_id: 7, quantity: 1 }, { store_inventory_id: 8, quantity: 2 }]);
    stale = true;
    await page.getByRole('button', { name: 'Add to Cart', exact: true }).nth(1).click();
    await page.getByText('This recommendation changed. Refresh and review.', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('grocerease-cart-5')).items.length), 2);
    const contextCleared = page.waitForResponse(response => response.url().endsWith('/context') && response.request().method() === 'DELETE');
    await page.getByRole('button', { name: 'Start new request', exact: true }).click();
    await contextCleared;
    await page.getByText(/For 5 people, I suggest tuna/).waitFor({ state: 'detached' });
    assert.ok(writes.some(w => w.path.endsWith('/context') && w.method === 'DELETE'));
    await query.fill('Restriction clarification');
    await page.getByRole('button',{name:'Get recommendations',exact:true}).click();
    await page.getByText('Which ingredients should I exclude, and which are allowed? Please state the updated restrictions.',{exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Add to Cart',exact:true}).count(),0);
    await query.fill('Chicken substitution');
    await page.getByRole('button',{name:'Get recommendations',exact:true}).click();
    await page.getByText(/Using chicken breast fillet instead of drumsticks/).waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('grocerease-cart-5')).items.length),2);
    await query.fill('Pantry only');
    await page.getByRole('button',{name:'Get recommendations',exact:true}).click();
    await page.getByText('Your stated pantry quantities cover this meal. No purchases are needed for this list.',{exact:true}).waitFor();
    await page.getByText('Preparation: Cook pasta according to its package.',{exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Add to Cart',exact:true}).count(),0);
    await page.getByRole('button', { name: 'Upload image', exact: true }).click();
    await page.locator('input[type=file]').setInputFiles({ name: 'meal.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64') });
    await page.getByRole('button', { name: 'Get recommendations', exact: true }).click();
    await page.getByRole('alert').getByText('Confirm that you agree to send this photo to Gemini.', { exact: true }).waitFor();
    assert.equal(writes.filter(w => w.path.endsWith('/image')).length, 0);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Get recommendations', exact: true }).click();
    await page.getByText(/Please confirm the dish or product/).waitFor();
    for (const button of await page.getByRole('button', { name: 'Add to Cart', exact: true }).all()) assert.equal(await button.isDisabled(), true);
    await page.getByRole('button', { name: 'Ask anything', exact: true }).click();
    await query.fill('Yes, spaghetti for 5');
    await page.getByRole('button', { name: 'Get recommendations', exact: true }).click();
    await page.getByText(/Please confirm the dish or product/).waitFor({ state: 'detached' });
    assert.equal(await page.getByRole('button', { name: 'Add to Cart', exact: true }).first().isDisabled(), false);
    const switchCount = writes.filter(w => w.path.endsWith('/selected-store')).length;
    await page.getByRole('button', { name: 'Switch to Other Store', exact: true }).click();
    await page.getByText('Switching stores clears your current cart. Continue?', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Keep current store', exact: true }).click();
    assert.equal(writes.filter(w => w.path.endsWith('/selected-store')).length, switchCount);
    assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('grocerease-cart-5')).items.length), 2);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);
    await page.screenshot({ path: output + 'meal-' + width + '.png', fullPage: true });
    await page.getByRole('button', { name: 'Switch to Other Store', exact: true }).click();
    await page.getByRole('button', { name: 'Clear cart and switch', exact: true }).click();
    await page.getByRole('heading', { name: 'Browse Store Products', exact: true }).waitFor();
    await page.getByText('Your cart is empty.', { exact: true }).waitFor();
    assert.equal(await page.locator('select').first().inputValue(), '2');
    cart = await page.evaluate(() => JSON.parse(sessionStorage.getItem('grocerease-cart-5')));
    assert.deepEqual(cart, { store_id: 2, items: [] });
    assert.ok(writes.some(w => w.path.endsWith('/selected-store') && w.body.store_id === 2));
    assert.ok(writes.every(w => !/orders|payments|refunds|claims/.test(w.path)));
    assert.deepEqual(errors, []);
    await context.close();
    console.log('PASS: meal quantities, stale cart data, context reset, photo consent/confirmation and explicit store switching at ' + width + 'px.');
  }
} finally { await browser?.close(); await server.close(); }
