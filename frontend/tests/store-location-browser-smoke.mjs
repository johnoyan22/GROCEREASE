// Production routes/components and the real MapLibre renderer, with controlled HTTP/GPS/style fixtures.
// No physical GPS, Google keys, orders, payments or working catalog changes.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const output = fileURLToPath(new URL('../../tmp/store-location-browser/', import.meta.url));
await mkdir(output, { recursive: true });
const initialProducts = JSON.parse(await readFile(new URL('../../backend/laravel/database/data/initial-products.json', import.meta.url), 'utf8')).items;
const categories = [...new Map(initialProducts.map(p => [p.category, {name:p.category,product_name:p.name,image_path:p.image_path}])).values()];
const baseStores = Array.from({ length: 55 }, (_, i) => ({ store_id: i + 1, store_name: i === 0 ? 'DEMO Store A' : i === 1 ? 'DEMO Store B' : 'DEMO Registered ' + (i + 1), address: 'Disposable fixture address', latitude: 0, longitude: i / 100000, location_ready: true, is_demo: true, opening_status: 'open', status: 'active', assigned_staff_count: 0 }));
baseStores[0].logo_url='/api/public/stores/1/logo?v=aaa';baseStores[1].logo_url='/api/public/stores/2/logo?v=bbb';
const mapStyle = { version: 8, sources: { fixture: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: '<a href="https://openfreemap.org/">OpenFreeMap</a> · © OpenMapTiles · © OpenStreetMap contributors' } }, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#edf2e6' } }, { id: 'empty', type: 'circle', source: 'fixture' }] };
async function moveMapPin(page) {
  const latitude = page.getByLabel('Latitude', { exact: true });
  const canvas = page.locator('[aria-label="Location map"] canvas.maplibregl-canvas');
  const box = await canvas.boundingBox();
  const old = await latitude.inputValue();
  await canvas.click({ position: { x: Math.min(box.width - 50, box.width / 2 + 60), y: 70 } });
  await page.waitForFunction(previous => document.querySelector('input[min="-90"][max="90"]').value !== previous, old);
  const pin = page.getByRole('button', { name: 'Selected location pin', exact: true });
  const pinBox = await pin.boundingBox(), beforeDrag = await latitude.inputValue();
  await page.mouse.move(pinBox.x + pinBox.width / 2, pinBox.y + pinBox.height / 2);
  await page.mouse.down(); await page.mouse.move(pinBox.x + pinBox.width / 2 + 40, pinBox.y + pinBox.height / 2 - 30, { steps: 8 }); await page.mouse.up();
  await page.waitForFunction(previous => document.querySelector('input[min="-90"][max="90"]').value !== previous, beforeDrag);
}
let browser, server;
try {
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'msedge', headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  for (const mapAvailable of [true, false].filter(value=>!process.env.QA_MAP_MODE || value === (process.env.QA_MAP_MODE==='available'))) {
    server = await createServer({ logLevel: 'error', cacheDir: output + 'vite-' + mapAvailable, define: { 'import.meta.env.VITE_MAP_STYLE_URL': JSON.stringify('https://tiles.openfreemap.org/styles/liberty') }, server: { host: '127.0.0.1', port: 0, hmr: false } });
    await server.listen(); const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
    for (const width of [1440, 390].filter(value=>!process.env.QA_WIDTH || value===Number(process.env.QA_WIDTH))) {
      const context = await browser.newContext({ viewport: { width, height: 950 } });
      await context.addCookies([{ name: 'XSRF-TOKEN', value: 'fixture', url: origin }]);
      await context.addInitScript(() => {
        window.__gpsCalls = 0;
        Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
          getCurrentPosition(success, failure) { window.__gpsCalls++; setTimeout(() => window.__geoCode ? failure({ code: window.__geoCode }) : success({ coords: { latitude: 0, longitude: 0, accuracy: window.__accuracy ?? 5 } }), 0); },
          watchPosition() { throw new Error('Continuous tracking is prohibited.'); },
        } });
      });
      let role = 'shopper', candidates = [20, 70].map((distance_m, i) => ({ ...baseStores[i], distance_m })), radius = 100, mapRequests = 0, googleRequests = 0, failMap = false, rejectLogo=false;
      const stores = structuredClone(baseStores), writes = [], errors = [];
      const user = () => ({ id: 5, email: 'fixture@example.test', email_verified_at: '2026-11-27', role: { slug: role }, profile: { first_name: 'Fixture', last_name: 'Account' } });
      await context.route('https://maps.googleapis.com/**', route => { googleRequests++; return route.abort(); });
      await context.route('https://tiles.openfreemap.org/**', route => { mapRequests++; return !mapAvailable || failMap ? route.abort() : route.fulfill({ contentType: 'application/json', body: JSON.stringify(mapStyle) }); });
      await context.route(/\/(?:api|sanctum)\//, async route => {
        const req = route.request(), url = new URL(req.url()), path = url.pathname;
        if (url.hostname === 'maps.googleapis.com' || url.hostname === 'tiles.openfreemap.org') return route.fallback();
        const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
        if (req.method() === 'OPTIONS' || path.endsWith('/csrf-cookie')) return json({});
        if (req.method() !== 'GET') {
          const multipart=(req.headers()['content-type']||'').includes('multipart/form-data');
          const body = multipart ? Object.fromEntries(await new Response(req.postDataBuffer(),{headers:{'Content-Type':req.headers()['content-type']}}).formData()) : req.postDataJSON(); writes.push({ path, body, method: req.method() });
          if (path.endsWith('/public/stores/nearby')) { assert.deepEqual(Object.keys(body).sort(), ['latitude', 'longitude']); return json({ radius_m: radius, stores: candidates, has_more: false }); }
          if (path.endsWith('/login')) return json({ user: user() });
          if (path.endsWith('/shopper/selected-store')) { const store=stores.find(s => s.store_id === body.store_id && s.status === 'active');return store ? json({store}) : json({message:'Store unavailable'},404); }
          if (path === '/api/admin/stores') { const store = { ...body, logo_url:body.logo?'/api/public/stores/99/logo?v=aaa':null, store_id: 99, status: 'active', assigned_staff_count: 0, location_ready: true, is_demo: true }; stores.push(store); return json({ store, message: 'Store created.' }, 201); }
          if(path==='/api/admin/stores/99'){
            if(rejectLogo){rejectLogo=false;return json({message:'Logo rejected; original retained.',errors:{logo:['Choose an image under 2 MB.']}},422);}
            assert.equal(body._method,'PUT');const store=stores.find(s=>s.store_id===99);store.logo_url=body.remove_logo==='1'?null:'/api/public/stores/99/logo?v=bbb';return json({store,message:'Store details saved.'});
          }
          return json({ message: 'Unexpected mutation ' + path }, 500);
        }
        if (path === '/api/public/categories') return json({ categories });
        if (path === '/api/user') return json(user());
        if(/\/public\/stores\/\d+\/logo$/.test(path))return path.includes('/stores/2/')?route.fulfill({status:404,body:''}):route.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=','base64')});
        if (path.endsWith('/dashboard/summary')) return json({ role, active_orders: 0, recent_active_orders: [], unread_notifications: 0 });
        if(path==='/api/shopper/orders')return json({orders:[],server_time:'2032-05-11T01:00:00Z'});
        if(path==='/api/shopper/cop-status')return json({cop:{allowed:true,strike_count:0},history:[]});
        if(path==='/api/shopper/order-notifications')return json({notifications:[],unread_count:0,has_more:false});
        if (path === '/api/public/stores') {
          const q = (url.searchParams.get('q') || '').toLowerCase(), page = Number(url.searchParams.get('page') || 1), rows = stores.filter(s => s.status === 'active' && (s.store_name + s.address).toLowerCase().includes(q));
          return json({ stores: rows.slice((page - 1) * 20, page * 20), has_more: rows.length > page * 20, page, radius_m: radius });
        }
        if (/\/public\/stores\/\d+$/.test(path)) { const store=stores.find(s => s.store_id === Number(path.split('/').at(-1)) && s.status === 'active');return store ? json({store}) : json({message:'Store unavailable'},404); }
        if (path === '/api/shopper/stores') return json({ stores: stores.filter(s=>s.status==='active') });
        if (path === '/api/admin/stores') {
          const query = (url.searchParams.get('q') || '').toLowerCase();
          const page = Number(url.searchParams.get('page') || 1);
          const rows = stores.filter(store => (store.store_name + store.address).toLowerCase().includes(query))
            .sort((left, right) => left.store_name.localeCompare(right.store_name));
          return json({ stores: rows.slice((page - 1) * 10, page * 10), summary: { registered: stores.length, active: stores.filter(store => store.status === 'active').length },
            pagination: { total: rows.length, current_page: page, per_page: 10, last_page: Math.max(1, Math.ceil(rows.length / 10)) }, accounting_mode: 'test' });
        }
        if (path.endsWith('/products')) {
          const id = Number(path.split('/')[4]);
          return json({ store: stores.find(s => s.store_id === id), products: [{ store_id: id, product_id: id * 10, store_inventory_id: id * 10, product_name: 'Fixture product', category: 'Staples', size: '1 piece', selling_price: '10.00', max_per_order: 10, available_stock: 20, stock_version: 1 }] });
        }
        return json({ message: 'Unknown read ' + path }, 404);
      });
      const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(20000);
      const trace=stage=>{if(process.env.QA_TRACE)console.log(width+' '+mapAvailable+': '+stage);};
      trace('public');
      await page.goto(origin + '/');
      await page.getByRole('button', { name: 'Use my location', exact: true }).waitFor();
      assert.equal(await page.evaluate(() => window.__gpsCalls), 0);
      assert.equal(await page.getByRole('button', {name:'Choose location',exact:true}).count(), 0);
      assert.equal(await page.getByLabel('Latitude', {exact:true}).count(), 0);
      assert.equal(await page.getByRole('button', {name:'Choose DEMO Store A',exact:true}).count(), 0);
      if (mapAvailable) {
        await page.getByText('Tap the map or drag the blue pin to set your location.', {exact:true}).waitFor();
        const canvas=page.locator('canvas.maplibregl-canvas'), box=await canvas.boundingBox();
        await canvas.click({position:{x:Math.min(box.width-50,box.width/2+50),y:70}});
        await page.getByRole('button',{name:'Use this location',exact:true}).waitFor();
        assert.equal(writes.filter(w=>w.path.endsWith('/public/stores/nearby')).length,0);
        await page.getByRole('button',{name:'Clear location',exact:true}).click();
      } else await page.getByText('Map unavailable. Use my location or continue to sign in.',{exact:true}).waitFor();
      const categoryCards=page.getByRole('region',{name:'Shop by category',exact:true});
      await categoryCards.getByRole('link',{name:'Shop Sauces',exact:true}).waitFor();
      assert.equal(await categoryCards.locator('img').count(),9);
      await categoryCards.scrollIntoViewIfNeeded();
      await page.waitForFunction(()=>[...document.querySelectorAll('#categories img')].every(img=>img.complete&&img.naturalWidth>0));
      for (const image of await categoryCards.locator('img').all()) { await image.scrollIntoViewIfNeeded(); await image.evaluate(img=>img.decode()); }
      assert.ok((await categoryCards.getByRole('link',{name:'Shop Sauces',exact:true}).innerText()).includes('Flavorful sauces'));
      await page.screenshot({path:output+'landing-'+mapAvailable+'-'+width+'.png',fullPage:true});
      for (const [code, text] of [[1, 'Location permission was denied.'], [2, 'Your location is unavailable.'], [3, 'Location request timed out.']]) {
        await page.evaluate(n => { window.__geoCode = n; }, code);
        await page.getByRole('button', {name:'Use my location',exact:true}).click();
        await page.getByRole('alert').filter({hasText:text}).waitFor();
      }
      await page.evaluate(()=>{window.__geoCode=0;});
      await page.evaluate(() => { window.__accuracy = 80; });
      await page.getByRole('button', { name: 'Use my location', exact: true }).click();
      await page.getByText(/Location accuracy is about 80 m/).waitFor();
      assert.equal(await page.evaluate(() => sessionStorage.getItem('grocerease-preferred-store')), null);
      candidates = [{ ...baseStores[0], distance_m: 20 }, { ...baseStores[1], distance_m: 25 }];
      await page.evaluate(() => { window.__accuracy = 5; });
      await page.getByRole('button', { name: 'Use my location', exact: true }).click();
      await page.getByText(/Location accuracy is about 5 m/).waitFor();
      assert.equal(await page.evaluate(() => sessionStorage.getItem('grocerease-preferred-store')), null);
      candidates = [20, 70].map((distance_m, i) => ({ ...baseStores[i], distance_m }));
      await page.getByRole('button', { name: 'Use my location', exact: true }).click();
      await page.getByText(/Nearby store: DEMO Store A/).waitFor();
      assert.deepEqual(await page.evaluate(() => JSON.parse(sessionStorage.getItem('grocerease-preferred-store'))), { store_id: 1 });
      await page.getByRole('button',{name:'Clear location',exact:true}).click();
      assert.equal(await page.evaluate(() => sessionStorage.getItem('grocerease-preferred-store')), null);
      candidates = [{ ...baseStores[1], distance_m: 10 }, { ...baseStores[0], distance_m: 60 }];
      await page.getByRole('button', { name: 'Use my location', exact: true }).click();
      await page.getByText(/Nearby store: DEMO Store B/).waitFor();
      assert.deepEqual(await page.evaluate(() => JSON.parse(sessionStorage.getItem('grocerease-preferred-store'))), {store_id:2});
      await page.goto(origin + '/login');
      await page.getByLabel('Email', { exact: true }).fill('fixture@example.test'); await page.getByLabel('Password', { exact: true }).fill('fixture-password');
      const restored = page.waitForResponse(response => response.url().endsWith('/shopper/selected-store') && response.request().postDataJSON().store_id === 2);
      await page.getByRole('button', { name: 'Login', exact: true }).click();
      await restored;
      trace('restored');
      await page.getByRole('region',{name:'Current shopping store',exact:true}).getByText('DEMO Store B', { exact: true }).waitFor();
      assert.ok(writes.some(w => w.path.endsWith('/selected-store') && w.body.store_id === 2));
      assert.equal(await page.evaluate(() => sessionStorage.getItem('grocerease-preferred-store')), null);
      await page.evaluate(() => sessionStorage.setItem('grocerease-cart-5', JSON.stringify({ store_id: 2, items: [{ store_inventory_id: 20, quantity: 1 }] })));
      await page.reload(); await page.getByRole('region',{name:'Current shopping store',exact:true}).getByText('DEMO Store B', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Change store', exact: true }).click();await page.getByText('Find stores near me',{exact:true}).click();
      const storeSearch=page.getByRole('region',{name:'Search registered stores',exact:true});
      await storeSearch.getByRole('button',{name:'Choose DEMO Store A',exact:true}).waitFor();assert.equal(await storeSearch.locator('li').count(),20);
      const validLogo=storeSearch.getByRole('button',{name:'Choose DEMO Store A',exact:true}).locator('img');await validLogo.evaluate(img=>img.decode());assert.ok(await validLogo.evaluate(img=>img.naturalWidth>0));
      const brokenLogo=storeSearch.getByRole('button',{name:'Selected store',exact:true});
      await brokenLogo.locator('[aria-label="Store logo unavailable"]').waitFor();await storeSearch.getByRole('button',{name:'Choose DEMO Registered 3',exact:true}).locator('[aria-label="Store logo unavailable"]').waitFor();
      await storeSearch.getByRole('button',{name:'Next stores',exact:true}).click();await storeSearch.getByText(/^Page 2 /).waitFor();await storeSearch.getByRole('button',{name:'Choose DEMO Registered 21',exact:true}).waitFor();
      await storeSearch.getByRole('button',{name:'Next stores',exact:true}).click();await storeSearch.getByRole('button',{name:'Choose DEMO Registered 55',exact:true}).waitFor();assert.equal(await storeSearch.locator('li').count(),15);
      await storeSearch.getByRole('searchbox',{name:'Search registered stores',exact:true}).fill('Registered 55');await storeSearch.getByRole('button',{name:'Choose DEMO Registered 55',exact:true}).waitFor();await page.waitForTimeout(250);assert.equal(await storeSearch.locator('li').count(),1);
      await storeSearch.getByRole('searchbox',{name:'Search registered stores',exact:true}).fill('');await storeSearch.getByRole('button',{name:'Choose DEMO Store A',exact:true}).waitFor();
      const sameStoreWrites=writes.filter(w=>w.path.endsWith('/shopper/selected-store')).length;
      trace('55 stores');
      await storeSearch.getByRole('button',{name:'Selected store',exact:true}).click();await page.getByRole('heading',{name:'Browse Products',exact:true}).waitFor();
      assert.deepEqual(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('grocerease-cart-5'))),{store_id:2,items:[{store_inventory_id:20,quantity:1}]});assert.equal(writes.filter(w=>w.path.endsWith('/shopper/selected-store')).length,sameStoreWrites,'Selecting the current store must not switch or clear the cart.');
      await page.getByRole('button',{name:'Change store',exact:true}).click();await page.getByText('Find stores near me',{exact:true}).click();
      candidates = [{ ...baseStores[0], distance_m: 20 }, { ...baseStores[1], distance_m: 70 }];
      await page.getByRole('button', { name: 'Use my location', exact: true }).click();
      await page.getByText(/GPS accuracy: approximately/).waitFor();
      const nearby = page.getByRole('region', { name: 'Nearby registered stores', exact: true });
      await nearby.getByRole('button', { name: 'Choose DEMO Store A', exact: true }).click();
      await page.getByRole('button', { name: 'Keep current store', exact: true }).click();
      assert.deepEqual(await page.evaluate(() => JSON.parse(sessionStorage.getItem('grocerease-cart-5'))), { store_id: 2, items: [{ store_inventory_id: 20, quantity: 1 }] });
      await page.getByRole('button',{name:'Use my location',exact:true}).click();await nearby.getByRole('button', { name: 'Choose DEMO Store A', exact: true }).click();
      await page.getByRole('button', { name: 'Clear cart and switch', exact: true }).click();
      trace('switched');
      await page.getByRole('region',{name:'Current shopping store',exact:true}).getByText('DEMO Store A', { exact: true }).waitFor();
      assert.deepEqual(await page.evaluate(() => JSON.parse(sessionStorage.getItem('grocerease-cart-5'))), { store_id: 1, items: [] });
      await page.getByRole('button',{name:'Change store',exact:true}).click();await page.getByText('Find stores near me',{exact:true}).click();await page.getByRole('button', { name: 'Choose on map', exact: true }).click();
      if (mapAvailable) {
        await page.getByText(/^Click the map or drag the blue location pin/).waitFor();
        const lookups = writes.filter(w => w.path.endsWith('/public/stores/nearby')).length;
        const initialLatitude = await page.getByLabel('Latitude', { exact: true }).inputValue();
        const marker = page.locator('[aria-label="Location map"]').getByRole('button', { name: 'DEMO Store B', exact: true });
        await marker.focus(); await marker.press('Enter');
        await page.getByText('DEMO Store B · Demo store · Disposable fixture address', { exact: true }).waitFor();
        assert.equal(await page.getByLabel('Latitude', { exact: true }).inputValue(), initialLatitude);
        await marker.press('Space');
        await page.getByText('DEMO Store B · Demo store · Disposable fixture address', { exact: true }).waitFor({ state: 'detached' });
        await moveMapPin(page);
        assert.equal(writes.filter(w => w.path.endsWith('/public/stores/nearby')).length, lookups);
        await page.locator('.maplibregl-ctrl-attrib').getByRole('link', { name: 'OpenFreeMap', exact: true }).waitFor();
        await page.screenshot({ path: output + 'map-ready-' + width + '.png', fullPage: true });
      } else {
        await page.getByText('Map unavailable. Enter coordinates or search registered stores.', { exact: true }).waitFor();
      }
      assert.ok(mapRequests > 0); assert.equal(googleRequests, 0);
      radius = 50; candidates = [];
      await page.getByLabel('Latitude', { exact: true }).fill('0'); await page.getByLabel('Longitude', { exact: true }).fill('0');
      await page.getByRole('button', { name: 'Confirm selected point and find stores', exact: true }).click();
      await page.getByText('No registered stores found within 50 m. Search by name to choose manually.', { exact: true }).waitFor();
      for (const [code, text] of [[1, 'Location permission was denied.'], [2, 'Your location is unavailable.'], [3, 'Location request timed out.']]) {
        await page.evaluate(n => { window.__geoCode = n; }, code);
        await page.getByRole('button', { name: 'Use my location', exact: true }).click();
        await page.getByRole('alert').filter({ hasText: text }).waitFor();
      }
      await page.evaluate(() => Object.defineProperty(navigator, 'geolocation', { configurable: true, value: undefined }));
      await page.getByRole('button', { name: 'Use my location', exact: true }).click();
      await page.getByRole('alert').filter({ hasText: 'Device location is not supported.' }).waitFor();
      await page.evaluate(() => Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false }));
      await page.getByRole('button', { name: 'Use my location', exact: true }).click();
      await page.getByRole('alert').filter({ hasText: 'Device location needs HTTPS' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);
      await page.screenshot({ path: output + 'shopper-' + mapAvailable + '-' + width + '.png', fullPage: true });
      assert.ok(writes.every(w => !/orders|payments|refunds|claims/.test(w.path)));
      stores[0].status='inactive';
      await page.evaluate(()=>sessionStorage.setItem('grocerease-cart-5',JSON.stringify({store_id:1,items:[{store_inventory_id:10,quantity:1}]})));
      await page.reload();
      await page.getByRole('alert').filter({hasText:'Your selected store is unavailable.'}).waitFor();
      assert.deepEqual(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('grocerease-cart-5'))),{store_id:1,items:[{store_inventory_id:10,quantity:1}]});
      await page.getByRole('alert').filter({hasText:'Your selected store is unavailable.'}).waitFor();
      await page.getByRole('region',{name:'Search registered stores',exact:true}).getByRole('button',{name:'Choose DEMO Store B',exact:true}).waitFor();
      stores[0].status='active';
      trace('map and inactive');
      await page.evaluate(()=>sessionStorage.setItem('grocerease-cart-5',JSON.stringify({store_id:null,items:[]})));
      for(const [query,heading] of [['tab=Orders','My Orders'],['tab=Profile','My Profile'],['tab=Notifications','Notifications'],['payment_order=9&payment_return=success','My Orders']]){
        await page.goto(origin+'/shopper/dashboard?'+query);await page.getByRole('heading',{name:heading,exact:true}).waitFor();assert.equal(await page.getByRole('searchbox',{name:'Search registered stores',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Choose a store',exact:true}).count(),0);
      }
      await page.goto(origin+'/shopper/dashboard?tab=Stores');await page.getByRole('heading',{name:'Stores',exact:true}).waitFor();await page.getByRole('button',{name:'Choose DEMO Store A',exact:true}).waitFor();
      trace('direct routes');
      await page.screenshot({path:output+'stores-page-'+mapAvailable+'-'+width+'.png'});
      await page.getByRole('searchbox',{name:'Search registered stores',exact:true}).fill('Registered 55');await page.getByRole('button',{name:'Choose DEMO Registered 55',exact:true}).click();await page.getByRole('heading',{name:'Browse Products',exact:true}).waitFor();
      assert.deepEqual(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('grocerease-cart-5'))),{store_id:55,items:[]});
      await page.goBack();await page.getByRole('heading',{name:'Stores',exact:true}).waitFor();await page.reload();await page.getByRole('button',{name:'Choose DEMO Store B',exact:true}).waitFor();assert.equal(await page.getByRole('searchbox',{name:'Search registered stores',exact:true}).evaluate(e=>e===document.activeElement),true);
      await page.evaluate(()=>{Object.defineProperty(window,'isSecureContext',{configurable:true,value:true});Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(success){window.__lateGPS=success;}}});});
      await page.getByText('Find stores near me',{exact:true}).click();await page.getByRole('button',{name:'Use my location',exact:true}).click();
      await page.getByRole('region',{name:'Search registered stores',exact:true}).getByRole('button',{name:'Choose DEMO Store B',exact:true}).click();await page.getByRole('heading',{name:'Browse Products',exact:true}).waitFor();
      const nearbyBefore=writes.filter(w=>w.path.endsWith('/public/stores/nearby')).length;
      await page.evaluate(()=>window.__lateGPS({coords:{latitude:0,longitude:0,accuracy:5}}));await page.waitForTimeout(100);
      assert.equal(writes.filter(w=>w.path.endsWith('/public/stores/nearby')).length,nearbyBefore);assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('grocerease-cart-5')).store_id),2,'Late GPS must not override an explicit store selection.');
      await page.goto(origin+'/shopper/dashboard?tab=Stores');await page.getByRole('button',{name:'Choose DEMO Store A',exact:true}).waitFor();
      trace('late GPS');
      if (mapAvailable) {
        failMap = true; await page.reload();
        await page.getByText('Find stores near me',{exact:true}).click();await page.getByRole('button', { name: 'Choose on map', exact: true }).click();
        await page.getByText('Map unavailable. Enter coordinates or search registered stores.', { exact: true }).waitFor();
        await page.getByRole('region', { name: 'Search registered stores', exact: true }).getByRole('button', { name: 'Selected store', exact: true }).waitFor();
        failMap = false;
        await page.addInitScript(() => {
          const original = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function(type, ...args) {
            return sessionStorage.getItem('fixture-no-webgl') && /webgl/i.test(type) ? null : original.call(this, type, ...args);
          };
        });
        await page.evaluate(() => sessionStorage.setItem('fixture-no-webgl', '1'));
        await page.reload();
        await page.getByText('Find stores near me',{exact:true}).click();await page.getByRole('button', { name: 'Choose on map', exact: true }).click();
        await page.getByText('Map unavailable. Enter coordinates or search registered stores.', { exact: true }).waitFor();
        await page.getByRole('region', { name: 'Search registered stores', exact: true }).getByRole('button', { name: 'Selected store', exact: true }).waitFor();
        await page.evaluate(() => sessionStorage.removeItem('fixture-no-webgl'));
        role = 'admin'; await page.goto(origin + '/admin/stores');
        await page.getByRole('button', { name: 'Create Store', exact: true }).click();
        assert.equal(await page.getByRole('checkbox', { name: 'Demonstration Store', exact: true }).count(), 0);
        await page.getByLabel('Store name', { exact: true }).fill('DEMO Origin'); await page.getByLabel('Store address', { exact: true }).fill('Zero-coordinate test fixture');
        await page.getByLabel('Store logo (optional)',{exact:true}).setInputFiles({name:'store.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=','base64')});
        assert.ok((await page.getByRole('region',{name:'Store logo',exact:true}).locator('img').getAttribute('src')).startsWith('blob:'));
        await page.getByRole('button', { name: 'Choose on map', exact: true }).click();
        await page.getByText(/^Click the map or drag the blue location pin/).waitFor();
        await page.getByLabel('Latitude', { exact: true }).fill('0'); await page.getByLabel('Longitude', { exact: true }).fill('0');
        await page.getByRole('checkbox', { name: 'I confirm this store location', exact: true }).check();
        await moveMapPin(page);
        assert.equal(await page.getByRole('checkbox', { name: 'I confirm this store location', exact: true }).isChecked(), false);
        await page.getByLabel('Latitude', { exact: true }).fill('0'); await page.getByLabel('Longitude', { exact: true }).fill('0');
        await page.getByRole('checkbox', { name: 'I confirm this store location', exact: true }).check();
        await page.screenshot({ path: output + 'admin-' + width + '.png', fullPage: true });
        await page.getByRole('button', { name: 'Create store', exact: true }).click();
        await page.getByText('Store created.', { exact: true }).waitFor();
        const saved = writes.find(w => w.path === '/api/admin/stores').body;
        assert.equal(Number(saved.latitude), 0); assert.equal(Number(saved.longitude), 0); assert.equal(saved.location_confirmed,'1'); assert.equal(saved.is_demo, undefined); assert.equal(saved.location_confirmed_at, undefined);
        await page.getByRole('searchbox', { name: 'Search stores' }).fill('DEMO Origin');
        await page.getByRole('button',{name:'Edit DEMO Origin (store 99)',exact:true}).click();
        const upload=page.getByLabel('Store logo (optional)',{exact:true});
        await upload.setInputFiles({name:'replacement.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=','base64')});
        rejectLogo=true;await page.getByRole('button',{name:'Save store details',exact:true}).click();await page.getByRole('alert').filter({hasText:'Logo rejected'}).waitFor();assert.equal(stores.find(s=>s.store_id===99).logo_url,'/api/public/stores/99/logo?v=aaa');
        await page.getByRole('button',{name:'Save store details',exact:true}).click();await page.getByText('Store details saved.',{exact:true}).waitFor();assert.equal(stores.find(s=>s.store_id===99).logo_url,'/api/public/stores/99/logo?v=bbb');
        await page.getByRole('button',{name:'Edit DEMO Origin (store 99)',exact:true}).click();await page.getByRole('button',{name:'Remove logo',exact:true}).click();assert.equal(await page.getByRole('region',{name:'Store logo',exact:true}).locator('img').count(),0);await page.getByRole('button',{name:'Save store details',exact:true}).click();await page.getByText('Store details saved.',{exact:true}).waitFor();assert.equal(stores.find(s=>s.store_id===99).logo_url,null);
      }
      assert.deepEqual(errors, []);
      await context.close(); console.log('PASS: store discovery, session restore, cart protection, GPS errors, ' + (mapAvailable ? 'MapLibre click/drag/keyboard popups, style failure and Admin location confirmation' : 'map-outage fallback') + ' at ' + width + 'px.');
    }
    await server.close(); server = null;
  }
} finally { await browser?.close(); await server?.close(); }
