// Optional live public-map check. One Cebu viewport per size; no GPS, accounts, orders or working data.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const output = fileURLToPath(new URL('../../tmp/openfreemap-live/', import.meta.url));
await mkdir(output, { recursive: true });
const entry = '/__live-map.js';
const source = `import React,{useState}from'react';import{createRoot}from'react-dom/client';import'/src/index.css';import Fields from'/src/components/location/LocationFields.jsx';function Fixture(){const[value,setValue]=useState({latitude:'',longitude:''});return React.createElement('main',{className:'mx-auto max-w-4xl p-4'},React.createElement('h1',null,'GrocerEase live public-map check'),React.createElement(Fields,{value,onChange:setValue,stores:[{store_id:1,store_name:'DEMO Map test marker',address:'Public city-view fixture only',latitude:10.3157,longitude:123.8854,location_ready:true,is_demo:true}]}));}createRoot(document.getElementById('root')).render(React.createElement(Fixture));`;
const server = await createServer({ logLevel: 'error', cacheDir: output + 'vite-cache', server: { host: '127.0.0.1', port: 0, hmr: false }, plugins: [{ name: 'map-live-check', resolveId(id) { if (id === entry) return '\0map-live-check'; }, load(id) { if (id === '\0map-live-check') return source; }, configureServer(vite) { vite.middlewares.use(async (req, res, next) => { if (!req.url?.startsWith('/__live-map?')) return next(); res.setHeader('Content-Type', 'text/html'); res.end(await vite.transformIndexHtml('/__live-map', '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><div id="root"></div><script type="module" src="' + entry + '"></script></body></html>')); }); } }] });
await server.listen(); const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
let browser, page;
try {
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'msedge', headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  for (const width of [1440, 390]) {
    page = await browser.newPage({ viewport: { width, height: 950 } });
    let styleLoaded = false, tilesLoaded = 0, googleRequests = 0; const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.url() === 'https://tiles.openfreemap.org/styles/liberty' && response.ok()) styleLoaded = true; if (response.url().startsWith('https://tiles.openfreemap.org/') && /\/(?:\d+)\/(?:\d+)\/(?:\d+)(?:\.|\?|$)/.test(response.url()) && response.ok()) tilesLoaded++; });
    page.on('request', request => { if (request.url().includes('maps.googleapis.com')) googleRequests++; });
    await page.addInitScript(() => { Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition() { throw new Error('GPS must not be requested by map rendering.'); }, watchPosition() { throw new Error('Continuous tracking is prohibited.'); } } }); });
    await page.goto(origin + '/__live-map?width=' + width);
    assert.equal(styleLoaded, false);
    await page.getByRole('button', { name: 'Choose on map', exact: true }).click();
    await page.getByText(/^Click the map or drag the blue location pin/).waitFor({ timeout: 25000 });
    assert.equal(styleLoaded, true); assert.ok(tilesLoaded > 0, 'The real map must load tiles, not just a style document.');
    await page.locator('.maplibregl-ctrl-attrib').getByRole('link', { name: 'OpenFreeMap', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);
    await page.screenshot({ path: output + 'cebu-' + width + '.png', fullPage: true });
    const canvas = page.locator('canvas.maplibregl-canvas'), box = await canvas.boundingBox();
    await canvas.click({ position: { x: Math.min(box.width - 50, box.width / 2 + 80), y: 70 } });
    await page.waitForFunction(() => document.querySelector('input[min="-90"][max="90"]').value !== '');
    assert.ok(Number.isFinite(Number(await page.getByLabel('Latitude', { exact: true }).inputValue())));
    assert.ok(Number.isFinite(Number(await page.getByLabel('Longitude', { exact: true }).inputValue())));
    assert.equal(googleRequests, 0); assert.deepEqual(errors, []);
    console.log('PASS: live OpenFreeMap style and ' + tilesLoaded + ' successful tile loads, attribution, click-to-pin and mobile width ' + width + 'px; no key or GPS.');
    await page.close(); page = null;
  }
} catch (error) { if (page && !page.isClosed()) await page.screenshot({ path: output + 'failure.png', fullPage: true }); throw error; }
finally { await browser?.close(); await server.close(); }
