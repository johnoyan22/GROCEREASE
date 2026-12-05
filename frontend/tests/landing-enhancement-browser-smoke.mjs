import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const output = fileURLToPath(new URL('../../tmp/landing-enhancement/', import.meta.url));
await mkdir(output, { recursive: true });
const styleUrl = 'https://tiles.openfreemap.org/styles/liberty';
const liveMap = process.env.QA_LANDING_LIVE_MAP === '1';
const fallbackPhoto = 'products/initial/ufc-spaghetti-sauce-250g.jpg';
const categories = [
  { name: 'Sauces', product_name: 'Fixture sauce', image_path: fallbackPhoto },
  { name: 'Snacks' }, { name: 'Staples' }, { name: 'Canned Goods' }, { name: 'Hair Care' },
  { name: 'Meat & Poultry' }, { name: 'Beverages' }, { name: 'Household' },
];
const artwork = [
  ['Beverages', 'beverages.webp'], ['Canned Goods', 'canned-goods.webp'], ['Snacks', 'snacks.webp'],
  ['Hair Care', 'personal-care.webp'], ['Staples', 'staples.webp'], ['Meat & Poultry', 'meat-poultry.webp'],
];
const navLabels = ['Home', 'How It Works', 'Categories', 'About'];
const server = await createServer({
  cacheDir: output + 'vite-cache', logLevel: 'error',
  define: { 'import.meta.env.VITE_MAP_STYLE_URL': JSON.stringify(styleUrl) },
  server: { host: '127.0.0.1', port: 0, hmr: false },
});
await server.listen();
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
let browser;

function visibleCategories(track) {
  return track.evaluate(rail => {
    const viewport = rail.getBoundingClientRect();
    return [...rail.children].filter(slide => {
      const rect = slide.getBoundingClientRect();
      return rect.left >= viewport.left - 2 && rect.right <= viewport.right + 2;
    }).map(slide => slide.lastElementChild.textContent.trim());
  });
}

async function waitForCategory(page, name) {
  await page.waitForFunction(expected => {
    const rail = document.querySelector('.landing-category-track');
    const originals = rail.querySelectorAll('li:not([aria-hidden])');
    const first = rail.children[0].offsetLeft;
    const start = originals[0].offsetLeft - first;
    const end = rail.children[originals.length * 2].offsetLeft - first;
    if (rail.scrollLeft < start - 1 || rail.scrollLeft >= end - 1) return false;
    const leading = [...rail.children].find(slide => Math.abs(slide.getBoundingClientRect().left - rail.getBoundingClientRect().left) <= 2);
    return leading?.lastElementChild.textContent.trim() === expected;
  }, name);
}

async function swipeLeft(context, page, track) {
  const box = await track.boundingBox();
  const touch = await context.newCDPSession(page);
  const left = box.x + box.width * 0.8;
  const middle = box.y + box.height / 2;
  try {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: left, y: middle }] });
    for (let step = 1; step <= 8; step++) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: left - step * box.width * 0.065, y: middle }] });
      await page.waitForTimeout(35);
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await touch.detach();
  }
}

try {
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL || 'msedge', headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  for (const [width, height] of [[1366, 900], [390, 844]]) {
    const mobile = width === 390;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(15000);
    page.setDefaultNavigationTimeout(30000);
    let policyFailed = false;
    let categoryFailure = false;
    let gate;
    let catalog = categories;
    const store = { store_id: 1, store_name: 'Fixture Supermarket', address: 'Cebu City', latitude: 10.3157, longitude: 123.8854, status: 'active', location_ready: true };
    let nearbyLookups = 0;
    await page.addInitScript(() => {
      window.gpsCalls = 0;
      Object.defineProperty(navigator, 'geolocation', { value: {
        getCurrentPosition(success) {
          window.gpsCalls++;
          success({ coords: { latitude: 10.3157, longitude: 123.8854, accuracy: 5 } });
        },
      } });
    });
    if (!liveMap) await context.route(styleUrl, route => route.fulfill({ json: {
      version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#edf2e6' } }],
    } }));
    await context.route(/\/api\//, async route => {
      const url = new URL(route.request().url());
      const send = (json, status = 200) => route.fulfill({ json, status });
      switch (url.pathname) {
        case '/api/public/categories':
          if (gate) await gate;
          return categoryFailure ? send({ message: 'Catalog unavailable' }, 503) : send({ categories: catalog });
        case '/api/public/stores':
          return send({ stores: [store], has_more: false });
        case '/api/public/stores/nearby':
          nearbyLookups++;
          return send({ stores: [{ ...store, distance_m: 5 }], radius_m: 100, has_more: false });
        case '/api/public/registration-policies':
          return policyFailed ? send({ message: 'Policies unavailable.' }, 503) : send({
            terms_version: 'test-terms-v1', privacy_version: 'test-privacy-v1', privacy_contact: null,
            cop: { enabled: true, maximum_centavos: 123456, temporary_threshold: 3, temporary_days: 14, permanent_threshold: 5 },
          });
        default:
          return send({}, 401);
      }
    });

    await page.goto(origin);
    await page.getByText('Tap the map or drag the blue pin to set your location.', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.gpsCalls), 0);
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    const links = nav.locator('#public-navigation a[href^="#"]');
    assert.deepEqual(await links.allTextContents(), navLabels);
    assert.equal(await nav.getByRole('searchbox').count(), 0);
    assert.equal(await nav.getByRole('link', { name: 'Login', exact: true }).getAttribute('href'), '/login');
    if (mobile) await nav.getByRole('button', { name: 'Open navigation' }).click();
    assert.equal(await nav.getByRole('link', { name: 'Register', exact: true }).getAttribute('href'), '/register');
    await nav.getByRole('link', { name: 'How It Works', exact: true }).click();
    await page.waitForURL('**/#how-it-works');
    await page.waitForFunction(() => Math.abs(document.querySelector('#how-it-works').getBoundingClientRect().top) <= 20);
    if (mobile) assert.equal(await nav.getByRole('button', { name: 'Open navigation' }).getAttribute('aria-expanded'), 'false');
    assert.deepEqual(await page.locator('main > section').evaluateAll(sections => sections.map(section => section.id)), ['products', 'how-it-works', 'categories', 'about']);
    assert.equal(await page.getByRole('heading', { name: 'Smart Grocery Shopping, Made Easy.' }).count(), 1);
    for (const name of ['Start Shopping', 'View Orders']) {
      assert.equal(await page.locator('#products').getByRole('link', { name, exact: true }).getAttribute('href'), '/login');
    }
    await page.getByRole('button', { name: 'Use my location' }).click();
    await page.getByText(/Nearby store: Fixture Supermarket/).waitFor();
    await page.getByRole('button', { name: 'Clear location' }).click();
    const map = page.getByLabel('Location map', { exact: true });
    await map.locator('canvas').click({ position: { x: 35, y: 55 } });
    await page.getByRole('button', { name: 'Use this location' }).click();
    await page.getByText(/Nearby store: Fixture Supermarket/).waitFor();
    await page.getByRole('button', { name: 'Clear location' }).click();
    assert.equal(nearbyLookups, 2);

    const track = page.getByRole('list', { name: 'Grocery categories' });
    const cards = track.locator('li:not([aria-hidden])');
    const card = name => cards.filter({ has: page.getByText(name, { exact: true }) });
    const waitForLoop = () => track.locator('li[aria-hidden]').first().waitFor({ state: 'attached' });
    await waitForLoop();
    assert.equal(await page.getByRole('region', { name: 'Shop by category' }).getByRole('button').count(), 0);
    assert.equal(await track.locator('a, button, [tabindex]').count(), 0);
    for (const [name, asset] of artwork) {
      const image = card(name).locator('img');
      assert.equal(await image.count(), 1);
      assert.ok((await image.getAttribute('src')).endsWith('/' + asset));
      await image.evaluate(element => { element.loading = 'eager'; return element.decode(); });
    }
    const sauce = card('Sauces');
    assert.ok((await sauce.locator('img').getAttribute('src')).endsWith(fallbackPhoto));
    assert.equal(await sauce.innerText(), 'Sauces');
    assert.equal(await card('Household').locator('img').count(), 0);
    const about = page.locator('#about');
    const illustration = about.locator('img');
    const imageBox = await illustration.boundingBox();
    const textBox = await about.getByRole('heading').boundingBox();
    assert.equal(await illustration.evaluate(async image => { image.loading = 'eager'; await image.decode(); return image.naturalWidth / image.naturalHeight; }), 16 / 9);
    assert.ok(mobile ? imageBox.y + imageBox.height <= textBox.y : imageBox.x + imageBox.width <= textBox.x);
    assert.equal(await about.getByRole('link', { name: 'Start Shopping' }).getAttribute('href'), '/login');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

    // Start the screenshot at the first category and the top of the page.
    await page.goto(origin);
    await page.getByText('Tap the map or drag the blue pin to set your location.', { exact: true }).waitFor();
    await waitForLoop();
    await page.evaluate(async () => {
      await Promise.all([...document.querySelectorAll('#categories img, #about img')].map(image => {
        image.loading = 'eager';
        return image.decode();
      }));
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    await waitForCategory(page, 'Beverages');
    assert.equal((await visibleCategories(track)).length, mobile ? 2 : 5);
    await page.screenshot({ path: output + (mobile ? 'mobile.png' : 'desktop.png'), fullPage: true, animations: 'disabled' });

    const landingUrl = page.url();
    if (mobile) await card('Beverages').tap();
    else await card('Beverages').click();
    assert.equal(page.url(), landingUrl);
    await track.press('ArrowLeft');
    await waitForCategory(page, 'Household');
    await track.press('ArrowRight');
    await waitForCategory(page, 'Beverages');
    assert.equal(await cards.count(), categories.length);
    if (mobile) {
      await track.scrollIntoViewIfNeeded();
      await swipeLeft(context, page, track);
      await page.waitForFunction(() => {
        const rail = document.querySelector('.landing-category-track');
        return Math.abs(rail.querySelector('li:not([aria-hidden])').getBoundingClientRect().left - rail.getBoundingClientRect().left) > 10;
      });
    } else {
      await track.hover();
      await page.evaluate(() => document.activeElement.blur());
      await page.waitForTimeout(3700);
      await waitForCategory(page, 'Beverages');
      await page.mouse.move(4, 4);
      await waitForCategory(page, 'Canned Goods');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForTimeout(3700);
      await waitForCategory(page, 'Canned Goods');
      await track.press('ArrowRight');
      await waitForCategory(page, 'Snacks');
    }

    const footer = page.getByRole('contentinfo');
    assert.deepEqual(await footer.getByRole('navigation').getByRole('link').allTextContents(), navLabels);
    const terms = footer.getByRole('button', { name: 'Terms and Conditions' });
    policyFailed = true;
    await terms.click();
    let dialog = page.getByRole('dialog', { name: 'Terms of Service' });
    await dialog.getByText('Policies unavailable.', { exact: false }).waitFor();
    policyFailed = false;
    await dialog.getByRole('button', { name: 'Retry' }).click();
    await dialog.getByText('₱1,234.56', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await terms.evaluate(button => document.activeElement === button), true);
    await footer.getByRole('button', { name: 'Privacy Policy' }).click();
    dialog = page.getByRole('dialog', { name: 'Privacy Policy' });
    await dialog.getByText('Version test-privacy-v1').waitFor();
    await dialog.getByRole('heading', { name: 'Account and session data' }).waitFor();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('link', { name: 'Login', exact: true }).click();
    await page.waitForURL('**/login');
    await page.goto(origin);
    if (mobile) await nav.getByRole('button', { name: 'Open navigation' }).click();
    await nav.getByRole('link', { name: 'Register', exact: true }).click();
    await page.waitForURL('**/register');
    console.log('PASS ' + width + 'px layout, navigation, all six assets, carousel, display-only category cards, map selection, policy and auth links.');

    if (mobile) {
      let release;
      gate = new Promise(resolve => { release = resolve; });
      categoryFailure = true;
      await page.goto(origin);
      await page.getByText('Loading categories…', { exact: true }).waitFor();
      release();
      gate = null;
      await page.getByText('Categories could not be loaded.', { exact: false }).waitFor();
      categoryFailure = false;
      await page.getByRole('button', { name: 'Try again', exact: true }).click();
      await waitForLoop();
      catalog = [];
      await page.goto(origin);
      await page.getByText('Category previews. Check your supermarket for current availability.').waitFor();
      assert.deepEqual(await cards.evaluateAll(items => items.map(item => item.lastElementChild.textContent.trim())),
        ['Beverages', 'Canned Goods', 'Snacks', 'Personal Care', 'Staples', 'Meat & Poultry']);
      await waitForLoop();
      catalog = categories.slice(0, 2);
      await page.goto(origin);
      await track.waitFor();
      assert.equal(await cards.count(), 2);
      assert.equal(await track.getAttribute('tabindex'), null);
      console.log('PASS loading, unavailable, retry, empty-catalog previews and non-scrolling category responses.');
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
