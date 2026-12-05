import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost:5173/shopper/dashboard' });
for (const name of ['window', 'document', 'sessionStorage', 'HTMLElement', 'HTMLInputElement', 'FormData', 'Event', 'MouseEvent']) {
  Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; };
const { act, createElement } = await import('react');
const { createRoot } = await import('react-dom/client');
const { MemoryRouter } = await import('react-router-dom');
let server, Dashboard, Checkout, AdminDashboard, TransactionRecords, AiSettings, root, userId, products, orders, unread, calls, failCatalog, channels, aiCartError, aiReply, aiDeferred, settingsData, notifications, unavailableStoreId, recoveryError, unresolvedCancellation;
const product = { store_id: 1, product_id: 3, stock_version: 1, store_inventory_id: 7, product_name: 'Rice', category: 'Staples', sku: 'RICE', size: '1kg', barcode: null, selling_price: '67.25', available_stock: 20, max_per_order: 5 };
// Always choose a future Philippine-local day; the original fixed October date expired.
const schedule = { pickup_date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + 86400000)), pickup_start: '10:00', pickup_end: '11:00' };
const key = '04a87418-5ada-4bee-9c35-3cb608cfa525';
const text = () => document.body.textContent;
function aiButton() { return [...document.querySelectorAll('button')].find(el => el.textContent.trim().startsWith('AI Recommendations')); }
function button(label) { return [...document.querySelectorAll('button')].find(el => el.textContent.trim() === label); }
async function settle() { await act(async () => { await new Promise(resolve => setTimeout(resolve, 15)); }); }
async function click(el) { assert.ok(el, 'Expected button'); await act(async () => el.dispatchEvent(new MouseEvent('click', { bubbles: true }))); await settle(); }
function json(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }); }
async function mount(path = '/shopper/dashboard') {
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(createElement(MemoryRouter, {initialEntries:[path]}, createElement(Dashboard))));
  await settle();
}
before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
  Dashboard = (await server.ssrLoadModule('/src/pages/shopper/ShopperDashboard.jsx')).default;
  Checkout = (await server.ssrLoadModule('/src/components/Shoppers/ShopperCheckout.jsx')).default;
  AdminDashboard = (await server.ssrLoadModule('/src/pages/admin/AdminDashboard.jsx')).default;
  TransactionRecords = (await server.ssrLoadModule('/src/components/orders/TransactionRecords.jsx')).default;
  AiSettings = (await server.ssrLoadModule('/src/components/Supervisor/SupervisorAiSettings.jsx')).default;
});
beforeEach(t => {
  sessionStorage.clear(); userId = 5; products = [product]; orders = []; notifications=[]; unread = 0; calls = []; failCatalog = false; channels = [];
  aiCartError = ''; aiReply = null; aiDeferred = null;
  unavailableStoreId = null; recoveryError = false;
  unresolvedCancellation = false;
  settingsData = { enabled: true, max_items: 5, ranking_basis: 'hybrid', included_categories: [], excluded_categories: [], include_alternatives: true, store_id: 1 };
  document.cookie = 'XSRF-TOKEN=test';
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    calls.push({ url, options });
    if (url.endsWith('/sanctum/csrf-cookie')) return new Response(null, { status: 204 });
    if (url.endsWith('/shopper/selected-store')) return json({ store: { store_id: JSON.parse(options.body).store_id } });
    if (url.endsWith('/supervisor/ai-recommendation/settings')) {
      if (options.method === 'PUT') { const body = JSON.parse(options.body); settingsData = { ...settingsData, ...body, updated_by: 9, updated_at: '2026-11-09T08:00:00Z' }; }
      return json({ data: settingsData, store: { store_id: 1, store_name: 'Store A' }, categories: ['Staples'], audit: [], dataset_rule: 'Completed paid fulfilled store purchases.' });
    }
    if (url.includes('/ai-recommendations')) {
      const storeId = Number(url.match(/stores\/(\d+)/)[1]);
      const items = products.filter(p => p.store_id === storeId).map(p => ({ ...p, name: p.product_name, reason: 'Available in this store' }));
      if (url.endsWith('/cart-check')) {
        if (aiCartError) return json({ message: aiCartError }, 409);
        const id = Number(url.match(/items\/(\d+)/)[1]);
        return json({ store_id: storeId, product: items.find(p => p.store_inventory_id === id) });
      }
      if (url.endsWith('/ask')) {
        if (aiDeferred) return aiDeferred;
        return json(aiReply ?? { store_id: storeId, data: { items: items.map(p => ({ ...p, quantity: 1, line_total: Number(p.selling_price) })), total: 67.25, parsed: { budget: 500 } }, meta: { enabled: true, understanding: 'keyword', estimate: true } });
      }
      if (url.includes('/alternatives/')) return json({ store_id: storeId, data: items, meta: { enabled: true, alternatives_enabled: true } });
      return json({ store_id: storeId, data: items, meta: { enabled: true, source: 'available' } });
    }
    if (url.includes('/public/stores')) { const id=new URL(url,'http://localhost:5173').pathname.split('/').at(-1); if(Number(id)===unavailableStoreId)return json({message:'Store unavailable'},404); return json(/^\d+$/.test(id)?{store:{store_id:Number(id),store_name:'Store '+id}}:{stores:[{store_id:1,store_name:'Store A',address:'A'},{store_id:2,store_name:'Store B',address:'B'}],has_more:false,page:1}); }
    if (url.endsWith('/user')) return json({ id: userId, role: { slug: 'shopper' }, email_verified_at: '2026-10-19', profile: { first_name: 'Shopper', last_name: String(userId) } });
    if (url.endsWith('/dashboard/summary')) {
      const active = orders.filter(order => ['waiting', 'preparing', 'ready_for_pickup'].includes(order.status));
      return json({ role: 'shopper', server_time: '2026-10-20T08:00:00Z', active_orders: active.length, recent_active_orders: active, unread_notifications: unread });
    }
    if (url.endsWith('/shopper/stores')) return json({ stores: [{ store_id: 1, store_name: 'Store A', address: 'A' }, { store_id: 2, store_name: 'Store B', address: 'B' }] });
    if (url.endsWith('/payment-options')) return json({ digital: { available: channels.length > 0, channels, reason: channels.length ? null : 'Sandbox setup unavailable' } });
    if (url.includes('/pickup-hours')) return json({ store_id: Number(url.match(/stores\/(\d+)/)[1]), hours: { date: new URL(url, 'http://localhost:5173').searchParams.get('date') || schedule.pickup_date, today: schedule.pickup_date, opens_at: '10:00', closes_at: '18:00', store_opens_at: '09:00', store_closes_at: '21:00', earliest_start_at: '10:00', windows: [{ pickup_start: '10:00', pickup_end: '11:00' }, { pickup_start: '11:00', pickup_end: '12:00' }] } });
    if (url.endsWith('/shopper/checkout/quote')) {
      const cart = JSON.parse(options.body);
      return json({ quote: { cop_policy: { maximum_centavos: 250000 }, store: { store_name: 'Store A', address: 'A' }, items: [{ store_inventory_id: 7, product_name: 'Rice', quantity: 2, unit_price_centavos: 6725, line_total_centavos: 13450 }], subtotal_centavos: 13450, total_centavos: 13450, service_fee_centavos: 0, pickup_window_start_at: '2026-10-21T02:00:00Z', pickup_window_end_at: '2026-10-21T03:00:00Z', cop_claim_deadline_at: '2026-10-21T13:00:00Z', payment_method: cart.payment_method }, quote_token: 'review-token' });
    }
    if (url.endsWith('/shopper/orders') && options.method !== 'POST') return json({orders,server_time:'2026-10-20T08:00:00Z'});
    if (/\/shopper\/orders\/9\/cancellation$/.test(url)) {
      assert.equal(options.method, 'PUT');
      if (unresolvedCancellation) return json({message:'Provider closure is unconfirmed. Reserved stock is preserved.'}, 409);
      const {reason} = JSON.parse(options.body);
      orders = orders.map(order => ({...order, status:'canceled', claim_status:'canceled', reservation_status:'released',
        history:[{id:1, new_status:'canceled', created_at:'2026-10-20T08:00:00Z', note:reason}]}));
      return json({message:'Order cancelled.', order:orders[0]});
    }
    if (url.endsWith('/shopper/cop-status')) return json({cop:{allowed:true,strike_count:0},history:[]});
    if (url.endsWith('/shopper/orders') && options.method === 'POST') {
      const cart = JSON.parse(options.body);
      return json({ order: { order_id: 9, order_reference: 'GE-ORD-00000009', store_id: 1, store_name: 'Store A', payment_method: cart.payment_method, payment_status: 'unpaid', status: 'waiting', total_centavos: 13450, reservation_status: 'active' } }, 201);
    }
    if (url.includes('/products')) {
      if (failCatalog) return json({ message: 'Catalog unavailable' }, 503);
      const storeId = Number(url.match(/stores\/(\d+)/)[1]);
      return json({ store: { store_id: storeId, store_name: storeId === 1 ? 'Store A' : 'Store B' }, products: products.filter(row => row.store_id === storeId) });
    }
    if (url.includes('/checkout-attempts/')) return recoveryError ? json({message:'Reconciliation unavailable'},503) : json({ order: { order_id: 9, order_reference: 'GE-ORD-00000009', store_id: 1, status: 'waiting', payment_status: 'unpaid', total_centavos: 13450 } });
    if (/\/order-notifications\/\d+\/read$/.test(url)) { notifications=notifications.map(n=>({...n,read_at:'2026-10-20T08:00:00Z'}));unread=0;return json({message:'Read'}); }
    if (url.endsWith('/shopper/order-notifications')) return json({ notifications, unread_count:unread, has_more:false });
    throw new Error('Unexpected request ' + url);
  });
});
afterEach(async () => { if (root) { await act(async () => root.unmount()); root = null; } });
after(async () => { await server.close(); dom.window.close(); });

test('header and dashboard open the same empty My Cart without placing an order', async () => {
  await mount();
  assert.ok(text().includes('You have no active orders.'));
  const cartButton = document.querySelector('[aria-label="Open My Cart, 0 items"]');
  await click(cartButton); assert.ok(text().includes('Your cart is empty'));
  assert.ok(button('Proceed to checkout').disabled);
  await click(button('Dashboard')); await click(button('View Cart'));
  assert.equal(document.querySelector('h1').textContent, 'My Cart');
  assert.equal(calls.filter(call => call.options.method === 'POST').length, 0);
});

test('Browse, My Cart, badge and dashboard share quantities and exact catalog totals across refresh', async () => {
  sessionStorage.setItem('grocerease-cart-5', JSON.stringify({ store_id: 1, items: [] }));
  await mount(); await click(button('Browse Products'));
  assert.equal(document.querySelector('[aria-label="Store products"] article details'), null);
  await click(button('Add to cart')); await click(document.querySelector('[aria-label="Increase quantity for Rice"]'));
  assert.ok(document.querySelector('[aria-label="Open My Cart, 2 items"]'));
  await click(document.querySelector('[aria-label="Open My Cart, 2 items"]')); assert.ok(text().includes('134.50'));
  assert.equal(document.querySelector('[aria-label="Cart items"] article details'), null);
  await click(button('Dashboard')); assert.ok(text().includes('134.50'));
  await act(async () => root.unmount()); root = null; await mount();
  assert.ok(document.querySelector('[aria-label="Open My Cart, 2 items"]')); assert.ok(text().includes('134.50'));
  await click(button('My Cart')); await click([...document.querySelectorAll('button')].find(el => el.textContent.startsWith('Remove')));
  assert.ok(document.querySelector('[aria-label="Open My Cart, 0 items"]')); assert.deepEqual(JSON.parse(sessionStorage.getItem('grocerease-cart-5')).items, []);
});

test('another Shopper and another store never inherit the previous cart', async () => {
  sessionStorage.setItem('grocerease-cart-5', JSON.stringify({ store_id: 1, items: [{ store_inventory_id: 7, quantity: 2 }] }));
  await mount(); await click(button('Browse Products'));
  await click(button('Change store'));
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,250));});
  await settle(); assert.ok(document.querySelector('[aria-label="Choose Store B"]'), text()); await click(document.querySelector('[aria-label="Choose Store B"]'));
  assert.ok(text().includes('Switch from Store A to Store 2?'));assert.ok(text().includes('clears all 2 items'));
  assert.ok(document.querySelector('[aria-label="Open My Cart, 2 items"]'));
  await click(button('Clear cart and switch')); assert.ok(document.querySelector('[aria-label="Open My Cart, 0 items"]'));
  assert.equal(JSON.parse(sessionStorage.getItem('grocerease-cart-5')).store_id, 2);
  await act(async () => root.unmount()); root = null; userId = 6; await mount();
  assert.ok(document.querySelector('[aria-label="Open My Cart, 0 items"]')); assert.ok(text().includes('0.00'));
});

test('failed catalog prices are unavailable and checkout stays disabled', async () => {
  sessionStorage.setItem('grocerease-cart-5', JSON.stringify({ store_id: 1, items: [{ store_inventory_id: 7, quantity: 2 }] }));
  failCatalog = true; await mount(); assert.ok(text().includes('Not available'));
  await click(button('My Cart')); assert.ok(text().includes('Catalog unavailable')); assert.ok(button('Proceed to checkout').disabled);
});

test('Stores opens ready to search, selects the first store and opens its catalog', async () => {
  await mount('/shopper/dashboard?tab=Stores');
  assert.equal(document.querySelector('main h1').textContent,'Stores');
  assert.ok(document.querySelector('input[placeholder="Store name or address"]'));
  assert.equal(button('Choose location'),undefined);
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,250));});
  await click(document.querySelector('[aria-label="Choose Store A"]'));
  assert.equal(document.querySelector('main h1').textContent,'Browse Products');
  assert.deepEqual(JSON.parse(sessionStorage.getItem('grocerease-cart-5')),{store_id:1,items:[]});
  assert.equal(document.querySelector('input[placeholder="Store name or address"]'),null);
});

test('selecting the current store with items opens Browse without clearing or writing the selected store again', async () => {
  const cart={store_id:1,items:[{store_inventory_id:7,quantity:2}]};
  sessionStorage.setItem('grocerease-cart-5',JSON.stringify(cart));
  await mount('/shopper/dashboard?tab=Stores');
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,250));});
  const writes=()=>calls.filter(call=>call.url.endsWith('/shopper/selected-store')).length, before=writes();
  await click(document.querySelector('[aria-label="Selected store"]'));
  assert.equal(document.querySelector('main h1').textContent,'Browse Products');
  assert.deepEqual(JSON.parse(sessionStorage.getItem('grocerease-cart-5')),cart);assert.equal(writes(),before);
});

test('canceling a store switch preserves items and an unavailable target never clears them', async () => {
  const cart={store_id:1,items:[{store_inventory_id:7,quantity:2}]};
  sessionStorage.setItem('grocerease-cart-5',JSON.stringify(cart));
  await mount('/shopper/dashboard?tab=Stores');
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,250));});
  await click(document.querySelector('[aria-label="Choose Store B"]'));await click(button('Keep current store'));
  assert.deepEqual(JSON.parse(sessionStorage.getItem('grocerease-cart-5')),cart);
  unavailableStoreId=2;await click(document.querySelector('[aria-label="Choose Store B"]'));
  assert.ok(text().includes('This store is unavailable.'));assert.deepEqual(JSON.parse(sessionStorage.getItem('grocerease-cart-5')),cart);
});

test('the header profile button shows a single icon and opens My Profile', async () => {
  await mount();
  const profileButton = document.querySelector('header [aria-label="Open your profile"]');
  assert.equal(profileButton.querySelectorAll('svg').length, 1);
  await click(profileButton);
  assert.equal(document.querySelector('#shopper-content h1')?.textContent, 'My Profile');
});

test('direct account and payment-return destinations do not require a store selection', async () => {
  for(const path of ['?tab=Profile','?tab=Notifications','?tab=Orders&order=9','?payment_order=9&payment_return=success']){
    await mount('/shopper/dashboard'+path);
    assert.equal(document.querySelector('input[placeholder="Store name or address"]'),null);
    assert.equal(document.querySelector('[aria-label="Current shopping store"]'),null);
    assert.equal(JSON.parse(sessionStorage.getItem('grocerease-cart-5')).store_id,null);
    await act(async()=>root.unmount());root=null;
  }
});

test('checkout recovery failure locks store choices and preserves the pending cart', async () => {
  const cart={store_id:1,items:[{store_inventory_id:7,quantity:2}]};sessionStorage.setItem('grocerease-cart-5',JSON.stringify(cart));
  const {saveCheckoutAttempt}=await import('../src/services/checkout.js');saveCheckoutAttempt(sessionStorage,5,{...cart,...schedule},key);recoveryError=true;
  await mount('/shopper/dashboard?tab=Stores');await act(async()=>{await new Promise(resolve=>setTimeout(resolve,250));});
  assert.equal(document.querySelector('[aria-label="Choose Store B"]').disabled,true);
  assert.deepEqual(JSON.parse(sessionStorage.getItem('grocerease-cart-5')),cart);
});

test('saved checkout recovery clears once and notifications use the real unread count', async () => {
  const cart = { store_id: 1, items: [{ store_inventory_id: 7, quantity: 2 }] };
  sessionStorage.setItem('grocerease-cart-5', JSON.stringify(cart));
  const { saveCheckoutAttempt } = await import('../src/services/checkout.js');
  saveCheckoutAttempt(sessionStorage, 5, { ...cart, ...schedule }, key);
  unread = 4; await mount();
  assert.ok(document.querySelector('[aria-label="Open My Cart, 0 items"]'));
  assert.ok(document.querySelector('[aria-label="Notifications, 4 unread"]'));
  assert.equal(sessionStorage.getItem('grocerease-checkout-5'), null);
  await click(button('Browse Products')); await click(button('Add to cart')); await click(button('Dashboard'));
  assert.ok(document.querySelector('[aria-label="Open My Cart, 1 items"]'));
});

async function input(el, value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await settle();
}

test('header search navigates to Browse and applies the entered product search', async () => {
  sessionStorage.setItem('grocerease-cart-5', JSON.stringify({ store_id: 1, items: [] }));
  await mount(); await input(document.querySelector('[aria-label="Search products"]'), 'no matching product');
  await click(document.querySelector('[aria-label="Search products in Browse"]'));
  assert.equal(document.querySelector('h1').textContent, 'Browse Products');
  assert.equal(document.querySelector('[aria-label="Search products"]').value, 'no matching product');
  assert.ok(text().includes('No matching active products'));
});

for (const method of ['cash_on_pickup', 'wallet', 'card']) test('Checkout requires a pickup window and automatically quoted totals for ' + method, async () => {
  channels = method === 'cash_on_pickup' ? [] : ['gcash', 'card'];
  let placed = 0;
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(createElement(Checkout, { cart: { store_id: 1, items: [{ store_inventory_id: 7, quantity: 2 }] }, userId: 5, onPlaced: () => { placed++; }, onClose: () => {} })));
  await settle();
  assert.ok(button('Place order').disabled);
  const wallet = document.querySelector('[value="wallet"]');
  assert.equal(wallet.disabled, channels.length === 0);
  if (method !== 'cash_on_pickup') await click(document.querySelector('[value="' + method + '"]'));
  await input(document.querySelector('input[type="date"]'), schedule.pickup_date);
  assert.equal(document.querySelectorAll('input[type="time"]').length, 0);
  await act(async () => { const window = document.querySelector('#checkout-pickup-window'); window.value = schedule.pickup_start + '/' + schedule.pickup_end; window.dispatchEvent(new Event('change', { bubbles: true })); });
  await settle();
  const action = method === 'cash_on_pickup' ? 'Place order' : 'Continue to payment';
  assert.equal(button(action).disabled, false);
  assert.equal(calls.filter(call => call.url.endsWith('/shopper/orders')).length, 0);
  const quote = calls.find(call => call.url.endsWith('/checkout/quote'));
  assert.equal(JSON.parse(quote.options.body).payment_method, method === 'cash_on_pickup' ? 'cash_on_pickup' : 'digital');
  await click(button(action));
  assert.equal(placed, 1); assert.ok(text().includes('GE-ORD-00000009 is recorded at Store A'));
  const body = JSON.parse(calls.find(call => call.url.endsWith('/shopper/orders')).options.body);
  assert.equal(body.pickup_start, schedule.pickup_start); assert.equal(body.quote_token, 'review-token');
  assert.ok(body.idempotency_key); assert.equal(body.payment_status, undefined);
});

test('Admin dashboard shows actual platform statistics and financial balances without supermarket sales', async t => {
  let finish;
  t.mock.method(globalThis, 'fetch', async () => new Promise(resolve => { finish = resolve; }));
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(createElement(MemoryRouter, null, createElement(AdminDashboard))));
  assert.ok(text().includes('Loading dashboard data...'));
  const data = { role: 'admin', server_time: '2026-10-20T08:00:00Z', total_users: 12, registered_stores: 5, active_stores: 3,
    paid_subscriptions: 2, pending_subscriptions: 3, overdue_subscriptions: 1, incentive_total_funding_centavos: 26000,
    subscription_revenue_centavos: 100000, incentive_available_centavos: 8000, incentive_reserved_centavos: 14000, incentive_disbursed_centavos: 4000,
    roles: [
      { slug: 'admin', name: 'Admin', user_count: 1 },
      { slug: 'supervisor', name: 'Supervisor', user_count: 3 },
      { slug: 'inventory_worker', name: 'Inventory Worker', user_count: 2 },
      { slug: 'shopper', name: 'Shopper', user_count: 6 },
    ],
  };
  await act(async () => finish(json(data))); await settle();
  assert.ok(text().includes('Admin Dashboard')); assert.ok(text().includes('Registered Stores')); assert.ok(text().includes('5'));
  assert.ok(text().includes('3 active')); assert.ok(text().includes('Paid')); assert.ok(text().includes('Pending')); assert.ok(text().includes('Overdue'));
  assert.ok(text().includes('₱1,000.00')); assert.ok(text().includes('₱260.00')); assert.ok(text().includes('₱180.00'));
  assert.ok(text().includes('₱80.00')); assert.ok(text().includes('₱140.00')); assert.ok(text().includes('₱40.00'));
  assert.ok(text().includes('Users by role')); assert.ok(text().includes('Inventory Worker')); assert.ok(text().includes('Shopper'));
  assert.equal(text().includes('Low Stock'), false); assert.equal(text().includes("Today's Sales"), false);
  t.mock.method(globalThis, 'fetch', async () => json({ message: 'Database unavailable' }, 503));
  await click(button('Refresh dashboard'));
  assert.ok(text().includes('Database unavailable')); assert.equal(text().includes('Financial summary'), false);
});

test('Admin dashboard renders genuine zero totals and an empty role distribution', async t => {
  const roles = [
    { slug: 'admin', name: 'Admin', user_count: 0 },
    { slug: 'supervisor', name: 'Supervisor', user_count: 0 },
    { slug: 'inventory_worker', name: 'Inventory Worker', user_count: 0 },
    { slug: 'shopper', name: 'Shopper', user_count: 0 },
  ];
  t.mock.method(globalThis, 'fetch', async () => json({
    role: 'admin', total_users: 0, registered_stores: 0, active_stores: 0,
    paid_subscriptions: 0, pending_subscriptions: 0, overdue_subscriptions: 0,
    incentive_total_funding_centavos: 0, subscription_revenue_centavos: 0,
    incentive_available_centavos: 0, incentive_reserved_centavos: 0, incentive_disbursed_centavos: 0, roles,
  }));
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(createElement(MemoryRouter, null, createElement(AdminDashboard))));
  await settle();
  assert.ok(text().includes('Admin Dashboard')); assert.ok(text().includes('Registered Stores'));
  assert.ok(text().includes('Users by role'));
  assert.match(document.querySelector('[role="img"]').getAttribute('aria-label'), /Admin 0, Supervisor 0, Inventory Worker 0, Shopper 0/);
  assert.equal(document.querySelector('[role="alert"]'), null);
});

test('transaction drill-down filters records by Philippine confirmation dates and supermarket', async t => {
  const calls = [];
  const transactions = [
    { transaction_id: 1, order_id: 9, order_reference: 'GE-ORD-00000009', store_id: 1, store_name: 'Store A', shopper_name: 'Account A', payment_method: 'cash_on_pickup', status: 'waiting', payment_status: 'paid', subtotal_centavos: 10000, service_fee_centavos: 0, amount_centavos: 10000, refund_status: 'not_required', confirmed_at: '2026-10-20 15:59:00' },
    { transaction_id: 2, order_id: 10, store_id: 2, store_name: 'Store B', shopper_name: 'Account B', payment_method: 'digital', status: 'waiting', payment_status: 'paid', subtotal_centavos: 20000, service_fee_centavos: 0, amount_centavos: 20000, refund_status: 'not_required', confirmed_at: '2026-10-20 16:01:00' },
  ];
  t.mock.method(globalThis, 'fetch', async url => {
    const request = new URL(url, 'http://localhost:8000');
    if (request.pathname.endsWith('/reports/stores')) return json({ stores: { data: [{ store_id: 1, store_name: 'Store A' }], current_page: 1, last_page: 1 } });
    calls.push(request);
    let rows = transactions;
    if (request.searchParams.get('from') === '2026-10-21') rows = rows.filter(row => row.order_id === 10);
    if (request.searchParams.get('store_id') === '1') rows = rows.filter(row => row.store_id === 1);
    return json({ transactions: rows, pagination: { current_page: 1, last_page: 1, per_page: 20, total: rows.length } });
  });
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(createElement(TransactionRecords, { role: 'admin' })));
  await settle(); assert.ok(text().includes('Transaction #1'), text()); assert.ok(text().includes('Transaction #2'));
  await input(document.querySelector('[aria-label="Payment report from date"]'), '2026-10-21');
  assert.ok(text().includes('200.00')); assert.equal(text().includes('Transaction #1'), false);
  const stores = document.querySelector('[aria-label="Filter by store"]');
  await act(async () => { stores.value = '1'; stores.dispatchEvent(new Event('change', { bubbles: true })); });
  assert.ok(text().includes('No confirmed transactions match these filters.'));
  assert.ok(calls.some(request => request.searchParams.get('from') === '2026-10-21'));
  assert.ok(calls.some(request => request.searchParams.get('from') === '2026-10-21' && request.searchParams.get('store_id') === '1'));
});

test('AI requires a selected supermarket and opens the existing store selector', async () => {
  await mount(); await click(aiButton());
  assert.ok(text().includes('Select a supermarket before requesting recommendations.'));
  assert.equal(calls.some(call => call.url.includes('/ai-recommendations')), false);
  await click(button('Choose supermarket'));
  assert.equal(document.querySelector('main h1').textContent,'Stores');
});

test('a guest store preference is revalidated through the server and restored only to an empty account workspace', async () => {
  sessionStorage.setItem('grocerease-preferred-store',JSON.stringify({store_id:2,latitude:10,longitude:123}));
  await mount(); await settle();
  assert.equal(JSON.parse(sessionStorage.getItem('grocerease-cart-5')).store_id,2);
  assert.ok(calls.some(call=>call.url.endsWith('/shopper/selected-store')&&JSON.parse(call.options.body).store_id===2));
  assert.equal(sessionStorage.getItem('grocerease-preferred-store'),null);
});

test('a guest preference cannot replace an existing account cart or restore an inactive store', async () => {
  sessionStorage.setItem('grocerease-cart-5',JSON.stringify({store_id:1,items:[{store_inventory_id:7,quantity:2}]}));
  sessionStorage.setItem('grocerease-preferred-store',JSON.stringify({store_id:2}));
  await mount();
  assert.deepEqual(JSON.parse(sessionStorage.getItem('grocerease-cart-5')),{store_id:1,items:[{store_inventory_id:7,quantity:2}]});
  assert.ok(text().includes('Your account’s saved store choice and cart were kept.'));
  await act(async()=>root.unmount());root=null;sessionStorage.clear();
  sessionStorage.setItem('grocerease-preferred-store',JSON.stringify({store_id:999}));
  await mount();
  assert.ok(text().includes('Your previously selected store is unavailable.'));
  assert.equal(JSON.parse(sessionStorage.getItem('grocerease-cart-5')).store_id,null);
  assert.equal(calls.some(call=>call.url.endsWith('/shopper/selected-store')&&JSON.parse(call.options.body).store_id===999),false);
});

test('AI Add to Cart updates My Cart, header and account persistence without duplicate rows', async () => {
  sessionStorage.setItem('grocerease-cart-5', JSON.stringify({ store_id: 1, items: [] }));
  await mount(); await click(aiButton()); await click(button('Add to Cart'));
  assert.ok(document.querySelector('[aria-label="Open My Cart, 1 items"]'));
  await click(button('Add to Cart'));
  const saved = JSON.parse(sessionStorage.getItem('grocerease-cart-5'));
  assert.deepEqual(saved.items, [{ store_inventory_id: 7, quantity: 2 }]);
  const check = calls.find(call => call.url.endsWith('/cart-check'));
  assert.deepEqual(JSON.parse(check.options.body), { quantity: 1, expected_price: '67.25', stock_version: 1 });
  await click(button('View My Cart'));
  assert.ok(text().includes('134.50')); assert.ok(text().includes('Rice'));
  await act(async () => root.unmount()); root = null; await mount();
  assert.ok(document.querySelector('[aria-label="Open My Cart, 2 items"]'));
  await act(async () => root.unmount()); root = null; userId = 6; await mount();
  assert.ok(document.querySelector('[aria-label="Open My Cart, 0 items"]'));
});

test('AI stock, price and quantity conflicts leave the real cart unchanged', async () => {
  sessionStorage.setItem('grocerease-cart-5', JSON.stringify({ store_id: 1, items: [] }));
  aiCartError = 'This recommendation changed. Refresh and review its current price and availability.';
  await mount(); await click(aiButton()); await click(button('Add to Cart'));
  assert.ok(text().includes(aiCartError));
  assert.ok(document.querySelector('[aria-label="Open My Cart, 0 items"]'));
  assert.deepEqual(JSON.parse(sessionStorage.getItem('grocerease-cart-5')).items, []);
});

test('AI text fallback and alternatives display estimates and never place or change an order', async () => {
  sessionStorage.setItem('grocerease-cart-5', JSON.stringify({ store_id: 1, items: [] }));
  await mount(); await click(aiButton());
  await click(button('Ingredients for spaghetti under ₱500'));
  assert.ok(text().includes('Local keyword/rule fallback'));
  assert.ok(text().includes('Estimates only')); assert.ok(text().includes('67.25'));
  await click([...document.querySelectorAll('button')].find(el => el.textContent === 'View alternatives'));
  assert.ok(text().includes('Alternatives for Rice'));
  assert.ok(text().includes('confirmed orders are never changed'));
  assert.equal(calls.some(call => call.url.endsWith('/shopper/orders') && call.options.method === 'POST'), false);
});

test('a slow AI response cannot reappear after switching supermarket', async () => {
  sessionStorage.setItem('grocerease-cart-5', JSON.stringify({ store_id: 1, items: [] }));
  let finish; aiDeferred = new Promise(resolve => { finish = resolve; });
  await mount(); await click(aiButton()); await click(button('Breakfast for 4 people'));
  await click(button('Change store'));
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,250));});
  await settle(); assert.ok(document.querySelector('[aria-label="Choose Store B"]'), text()); await click(document.querySelector('[aria-label="Choose Store B"]')); await settle();
  await click(aiButton());
  await act(async () => finish(json({ store_id: 1, data: { items: [{ ...product, name: 'OLD STORE RESULT' }] }, meta: { enabled: true } }))); await settle();
  assert.equal(text().includes('OLD STORE RESULT'), false);
  assert.equal(text().includes('Rice'), false);
  assert.deepEqual(JSON.parse(sessionStorage.getItem('grocerease-cart-5')), { store_id: 2, items: [] });
});

test('Supervisor recommendation settings survive refresh and keep assigned-store ownership', async () => {
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(createElement(AiSettings))); await settle();
  const count = document.querySelector('input[type="number"]');
  await input(count, '3'); await click(button('Save recommendation settings'));
  assert.ok(text().includes('Recommendation settings saved.'));
  await click(button('Refresh AI settings'));
  assert.equal(document.querySelector('input[type="number"]').value, '3');
  const write = calls.find(call => call.url.endsWith('/supervisor/ai-recommendation/settings') && call.options.method === 'PUT');
  const body = JSON.parse(write.options.body);
  assert.equal(body.expected_store_id, 1); assert.equal(body.store_id, undefined); assert.equal(body.updated_by, undefined);
});

const testOrder=()=>({order_id:9,order_reference:'GE-ORD-00000009',store_id:1,store_name:'Store A',status:'waiting',payment_method:'cash_on_pickup',payment_status:'unpaid',reservation_status:'active',claim_status:'awaiting_preparation',subtotal_centavos:6725,service_fee_centavos:0,total_centavos:6725,created_at:'2026-10-20T08:00:00Z',pickup_window_start_at:'2026-10-21T02:00:00Z',pickup_window_end_at:'2026-10-21T03:00:00Z',history:[],items:[{order_item_id:1,product_name:'Rice',quantity:1,unit_price_centavos:6725,line_total_centavos:6725}]});
test('Shopper orders follow backend stage changes and omit the duplicate notification inbox',async()=>{
  orders=[testOrder()];sessionStorage.setItem('grocerease-cart-5',JSON.stringify({store_id:1,items:[]}));await mount();await click(button('My Orders'));
  const current=()=>document.querySelector('[aria-label="Order progress"] [aria-current="step"]')?.textContent;
  assert.match(current(),/^Waiting/);assert.equal(calls.some(c=>c.url.endsWith('/order-notifications')),false);
  orders=[{...orders[0],status:'preparing'}];await click(button('Refresh orders'));assert.match(current(),/^Preparing/);
  orders=[{...orders[0],status:'ready_for_pickup',payment_method:'digital',payment_status:'unpaid'}];await click(button('Refresh orders'));assert.match(current(),/^Waiting/);assert.equal(button('Show QR / pickup PIN'),undefined);
  orders=[{...orders[0],status:'canceled',claim_status:'canceled'}];await click(button('Refresh orders'));assert.equal(current(),undefined);assert.ok(text().includes('Cancelled'));
  assert.ok(text().includes('Price breakdown'));assert.equal(document.querySelectorAll('table').length,0);
});
for (const method of ['cash_on_pickup', 'digital']) {
  test('Shopper cancellation shows the saved Cancelled order and separate unpaid payment for '+method, async t => {
    t.mock.method(window, 'confirm', () => true);
    orders = [{...testOrder(), payment_method:method}];
    await mount();
    await click(button('My Orders'));
    const card = () => document.querySelector('[aria-label="GE-ORD-00000009"]');
    const reason = card().querySelector('textarea');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(reason, 'Changed plans');
      reason.dispatchEvent(new Event('input', {bubbles:true}));
    });
    const submit = async () => {
      await act(async () => card().querySelector('form').dispatchEvent(new Event('submit', {bubbles:true, cancelable:true})));
      await settle();
    };
    if (method === 'digital') {
      unresolvedCancellation = true;
      await submit();
      assert.match(card().textContent, /Cancellation pending.*Reserved stock is preserved/);
      assert.equal(orders[0].reservation_status, 'active');
      assert.ok(button('Cancel Waiting order'));
      unresolvedCancellation = false;
    }
    await submit();
    assert.match(card().textContent, /Cancelled/);
    assert.ok([...card().querySelectorAll('dd')].some(node => node.textContent === 'Unpaid'));
    assert.match(card().querySelector('ol').textContent, /Cancelled.*Changed plans/);
    assert.equal(button('Cancel Waiting order'), undefined);
    assert.equal(orders[0].reservation_status, 'released');
  });
}
test('Inbox read state updates the header count and View order opens the matching saved order',async()=>{
  orders=[testOrder()];notifications=[{id:1,order_id:9,message:'Your order update',read_at:null,created_at:'2026-10-20T08:00:00Z'}];unread=1;
  await mount();await click(document.querySelector('[aria-label="Notifications, 1 unread"]'));
  assert.ok(text().includes('Unread'));await click(button('Mark read'));assert.ok(document.querySelector('[aria-label="Notifications, 0 unread"]'));assert.equal(button('Mark read'),undefined);
  await click(button('View order'));assert.equal(document.querySelector('h1').textContent,'My Orders');assert.ok(document.querySelector('[aria-label="GE-ORD-00000009"]'));
});
