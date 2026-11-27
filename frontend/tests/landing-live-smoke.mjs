// Optional live check: Laravel must be running on :8000. Public reads only; no GPS or mutations.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const output = fileURLToPath(new URL('../../tmp/landing-live/', import.meta.url));
await mkdir(output, { recursive: true });
const server = await createServer({ logLevel: 'error', cacheDir: output + 'vite-cache', server: { host: '127.0.0.1', port: 0, hmr: false } });
await server.listen();
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
let browser, page;
try {
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'msedge', headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  for (const width of [1440, 390].filter(width => !process.env.QA_WIDTH || width === Number(process.env.QA_WIDTH))) {
    page = await browser.newPage({ viewport: { width, height: 950 } });
    const errors = [], mutations = [];
    let tiles = 0;
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', request => { if (request.url().startsWith('https://tiles.openfreemap.org/')) console.error('Public map request failed:', request.url(), request.failure()?.errorText); });
    page.on('console', message => { if (message.type() === 'error' && message.text().includes('Map')) console.error('Map renderer:', message.text()); });
    page.on('request', request => { if (/\/api\//.test(request.url()) && request.method() !== 'GET') mutations.push(request.url()); });
    page.on('response', response => { if (/^https:\/\/tiles\.openfreemap\.org\/.*\/\d+\/\d+\/\d+(?:\.|\?|$)/.test(response.url()) && response.ok()) tiles++; });
    await page.addInitScript(() => Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition() { throw new Error('Landing must not request GPS on mount.'); } } }));
    await page.goto(origin + '/');
    await page.getByText('Tap the map or drag the blue pin to set your location.', { exact: true }).waitFor({ timeout: 30000 });
    await page.getByRole('region', { name: 'Shop by category', exact: true }).scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll('#categories img')];
      return images.length > 0 && images.every(img => img.complete && img.naturalWidth > 0);
    });
    // Visit every lazy image before a full-page capture so offscreen cards are painted.
    for (const image of await page.locator('#categories img').all()) {
      await image.scrollIntoViewIfNeeded(); await image.evaluate(img => img.decode());
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    assert.ok(tiles > 0, 'The immediate landing map must load real map tiles.');
    assert.equal(await page.getByRole('button', { name: 'Choose on map', exact: true }).count(), 0);
    assert.equal(await page.getByLabel('Latitude', { exact: true }).count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);
    await page.screenshot({ path: output + width + '.png', fullPage: true });
    assert.deepEqual(mutations, []); assert.deepEqual(errors, []);
    console.log('PASS: immediate live landing map, ' + tiles + ' real tile loads, live catalog photos and mobile fit at ' + width + 'px.');
    await page.close(); page = null;
  }
} catch (error) {
  if (page && !page.isClosed()) await page.screenshot({ path: output + 'failure.png', fullPage: true });
  throw error;
} finally { await browser?.close(); await server.close(); }
