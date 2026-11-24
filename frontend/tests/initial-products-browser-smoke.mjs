// Production catalog/cart components with the committed photos, using a read-only copy of catalog data.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const output = fileURLToPath(new URL('../../tmp/initial-products-browser/', import.meta.url)); await mkdir(output, { recursive: true });
const manifest = JSON.parse(await readFile(new URL('../../backend/laravel/database/data/initial-products.json', import.meta.url), 'utf8'));
let products;
if (process.env.CATALOG_QA_LIVE === '1') products = JSON.parse(await readFile(new URL('../../tmp/initial-catalog-live.json', import.meta.url), 'utf8')).products;
else products = manifest.items.map((item,i) => ({ store_inventory_id: i+1, product_id: i+1, store_id: 1, product_name: item.name, category: item.category, size: item.size_amount+' '+item.size_unit, selling_price: item.price, image_path: item.image_path, available_stock: 20, sku: 'GE-QA-'+i, max_per_order: null }));
const entry = '/__initial-products.js';
const source = "import React,{useState}from'react';import{createRoot}from'react-dom/client';import'/src/index.css';import Browse from'/src/components/Shoppers/ShopperBrowseProducts.jsx';import Cart from'/src/components/Shoppers/ShopperMyCart.jsx';import{cartSummary,changeCartQuantity}from'/src/services/cart.js';const products="+JSON.stringify(products)+";function Fixture(){const[cart,setCart]=useState({store_id:1,items:[]}),[search,setSearch]=useState(''),[view,setView]=useState('browse');const store={store_id:1,store_name:'Super Metro',address:'Catalog testing'};const summary=cartSummary(cart,products);const shopping={cart,storeId:1,stores:[store],catalog:{store,products,loading:false,error:''},storesLoading:false,storesError:'',summary,quantity:cart.items.reduce((a,i)=>a+i.quantity,0),pricesAvailable:true,refresh:()=>{},switchStore:()=>{},changeQuantity:(product,quantity)=>setCart(current=>changeCartQuantity(current,1,product,quantity)),removeItem:id=>setCart(current=>({...current,items:current.items.filter(i=>i.store_inventory_id!==id)})),message:'',recovery:{loading:false,error:''},locked:false};return view==='browse'?React.createElement(Browse,{shopping,search,setSearch,onViewCart:()=>setView('cart')}):React.createElement(Cart,{shopping,userId:1,onContinue:()=>setView('browse')});}createRoot(document.getElementById('root')).render(React.createElement(Fixture));";
const server = await createServer({ logLevel: 'error', cacheDir: output+'vite-cache', server: { host: '127.0.0.1', port: 0, hmr: false }, plugins: [{
  name: 'initial-products-qa', resolveId(id) { if (id === entry) return '\0initial-products-qa'; }, load(id) { if (id === '\0initial-products-qa') return source; },
  configureServer(vite) { vite.middlewares.use(async (req,res,next) => { if (!req.url?.startsWith('/__initial-products?')) return next(); res.setHeader('Content-Type','text/html'); res.end(await vite.transformIndexHtml('/__initial-products','<html><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><div id="root"></div><script type="module" src="'+entry+'"></script></body></html>')); }); },
}] });
await server.listen(); const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
let browser;
try {
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'msedge', headless: true });
  for (const width of [1660,390]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 } }), page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin+'/__initial-products?fixture');
    await page.getByRole('heading', { name: 'Browse Store Products', exact: true }).waitFor();
    assert.equal(await page.locator('article').count(), 18);
    for (const item of manifest.items) {
      const card = page.locator('article').filter({ has: page.getByRole('heading', { name: item.name, exact: true }) });
      await card.scrollIntoViewIfNeeded();
      const photo = card.locator('img');
      await photo.waitFor();
      await photo.evaluate(image => image.complete && image.naturalWidth > 0 ? Promise.resolve() : new Promise((resolve,reject) => { image.onload=resolve; image.onerror=reject; }));
      assert.ok((await photo.getAttribute('src')).startsWith('/products/initial/'));
    }
    for (const category of [...new Set(products.map(p => p.category))]) {
      await page.getByLabel('Product category', { exact: true }).selectOption(category);
      assert.equal(await page.locator('article').count(), 2, category);
    }
    await page.getByLabel('Product category', { exact: true }).selectOption('');
    await page.getByLabel('Search store products', { exact: true }).fill('UFC');
    assert.equal(await page.locator('article').count(), 2);
    await page.getByLabel('Search store products', { exact: true }).fill('');
    await page.evaluate(() => scrollTo(0,0)); await page.screenshot({ path: output+'catalog-'+width+'.png', fullPage: true });
    const chicken = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Fresh Chicken Drumsticks', exact: true }) });
    await chicken.getByRole('button', { name: 'Add to cart', exact: true }).click();
    await page.getByRole('button', { name: 'View Cart', exact: true }).click();
    await page.getByRole('heading', { name: 'My Cart', exact: true }).waitFor(); await page.getByRole('heading', { name: 'Fresh Chicken Drumsticks', exact: true }).waitFor();
    assert.equal(await page.locator('article img').count(),1);
    await page.getByRole('button', { name: 'Continue Shopping', exact: true }).click();
    const coke = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Coke', exact: true }) });
    const before = await coke.locator('img').getAttribute('src');
    await page.route('**'+before+'*', route => route.abort('failed'));
    await coke.locator('img').evaluate(image => { image.src += '?failed=1'; });
    await page.getByLabel('No image for Coke', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth+1), true);
    assert.deepEqual(errors,[]);
    console.log('PASS: 18 real local photos, nine two-product categories, search, 1kg chicken cart, image fallback and mobile layout at '+width+'px.');
    await context.close();
  }
} finally { await browser?.close(); await server.close(); }
