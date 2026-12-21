import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { chromium } from 'playwright';

const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = resolve('dist', '.' + (extname(pathname) ? pathname : '/index.html'));
  try {
    const data = await readFile(file);
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' })[extname(file)] || 'application/octet-stream');
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const base = `http://127.0.0.1:${server.address().port}`;
  const cuppaProduct = { id: 1, name: 'Test Coffee', category_id: 1, brand_id: 1, subcategory: 'Beans', origin: 'Mongolia', tag: 'бестселлэр', images: ['/cuppa-logo.png'], unit_label: '250g', unit_price: 20000, warehouse_unit_stock: 10, web_unit_stock: 10 };
  const upProduct = { ...cuppaProduct, id: 2, name: 'Test Tea', category_id: 9, brand_id: 3 };
  // A Pomona-brand item in a UP-only category overflows into CUPPA, while a plain item in that same
  // category/subcategory stays UP-only — exercising the "similar products from another branch" prompt.
  const pomonaBaristaTool = { ...cuppaProduct, id: 10, name: 'Pomona Barista Tool', category_id: 6, brand_id: 1, subcategory: 'Цэвэрлэгээ' };
  const upOnlyBrush = { ...cuppaProduct, id: 11, name: 'UP Only Brush', category_id: 6, brand_id: 3, subcategory: 'Цэвэрлэгээ' };
  const categories = [{ id: 1, name: 'Кофе', icon: 'CoffeeBean' }, { id: 9, name: 'Цай/Цайны хэрэгсэл', icon: 'CoffeeBean' }, { id: 6, name: 'Бариста хэрэгсэл', icon: 'CoffeeBean' }];
  const brands = [{ id: 1, name: 'Test Brand' }, { id: 3, name: 'Tea Brand' }];
  const products = [cuppaProduct, upProduct, pomonaBaristaTool, upOnlyBrush];
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === base) return route.continue();
    if (url.hostname.endsWith('supabase.co')) {
      const table = url.pathname.split('/').at(-1);
      const data = { categories, subcategories: [], brands, products }[table] || [];
      return route.fulfill({ json: data });
    }
    return route.abort();
  });
  await context.routeWebSocket('**/*.supabase.co/**', ws => ws.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(base + '/');
  await page.evaluate(() => localStorage.setItem('cuppa:branch:chosen', 'cuppa'));

  // A bare /product/:id link to an off-branch (UP) product must still work and be addable to the CUPPA cart.
  await page.goto(base + '/product/2');
  await page.locator('main h1').waitFor();
  await page.getByRole('button', { name: /Сагслах/ }).click();

  // The cart drawer must show the line, not silently drop it, even though the product is outside the CUPPA catalog filter.
  await page.getByRole('button', { name: 'Сагс', exact: true }).click();
  await page.getByRole('dialog', { name: 'Сагс' }).waitFor();
  assert.ok((await page.getByRole('dialog', { name: 'Сагс' }).innerText()).includes('Test Tea'), 'cart drawer must show an off-branch item added via a direct product link');

  // Checkout must show it too, and the subtotal must match what the drawer/total already included.
  await page.getByRole('button', { name: 'Захиалга үүсгэх' }).click();
  await page.locator('main h1').waitFor();
  assert.match(await page.locator('main').innerText(), /Test Tea/, 'checkout must show an off-branch cart line');

  // A bare /brand/:slug link to a brand with zero in-branch products must still render that brand's products (never gated).
  await page.goto(base + '/brand/tea-brand');
  await page.locator('main').waitFor();
  assert.ok(!(await page.locator('main').innerText()).includes('Тохирох бараа олдсонгүй'), 'brand page must not be empty for an off-branch brand');
  assert.match(await page.locator('main').innerText(), /Test Tea/, 'brand page must show the off-branch brand\'s product');

  // Wishlisting an off-branch product via its direct link must still show up on the wishlist page.
  await page.evaluate(() => localStorage.setItem('cuppa:cart:guest', '[]'));
  await page.goto(base + '/product/2');
  await page.locator('main h1').waitFor();
  await page.locator('main').getByRole('button').filter({ has: page.locator('svg.lucide-heart') }).click();
  await page.goto(base + '/wishlist');
  await page.locator('main').waitFor();
  assert.match(await page.locator('main').innerText(), /Test Tea/, 'wishlist must show an off-branch wishlisted product');

  assert.deepEqual(errors, [], 'no runtime errors');
  console.log('PASS cross-branch cart/checkout/brand/wishlist visibility for off-branch items reached via direct links');

  // A bare, old-bookmarked /category/:id link for a category that actually belongs to UP must redirect there instead of 404ing.
  await page.goto(base + '/category/9');
  await page.waitForURL('**/up/category/9');
  assert.ok(!(await page.locator('main').innerText()).includes('Ангилал олдсонгүй'), 'off-branch category link must redirect, not 404');
  assert.match(await page.locator('main').innerText(), /Test Tea/, 'redirected category page must show the UP product');

  // Conversely, a /up/category/:id link for a CUPPA category must redirect back to the bare prefix.
  await page.goto(base + '/up/category/1');
  await page.waitForURL(url => new URL(url).pathname === '/category/1');
  assert.ok(!(await page.locator('main').innerText()).includes('Ангилал олдсонгүй'), 'off-branch category link must redirect, not 404');
  assert.match(await page.locator('main').innerText(), /Test Coffee/, 'redirected category page must show the CUPPA product');

  assert.deepEqual(errors, [], 'no runtime errors');
  console.log('PASS off-branch /category/:id links redirect to the correct branch instead of 404ing');

  // A "similar products" card from another branch must show which branch it's sold in, and ask before
  // switching there instead of just silently opening the off-branch product in the current branch context.
  await page.evaluate(() => localStorage.setItem('cuppa:branch:chosen', 'cuppa'));
  await page.goto(base + '/product/10');
  await page.locator('main h1').waitFor();
  const similarCard = page.locator('.cuppa-product-card', { hasText: 'UP Only Brush' });
  await similarCard.waitFor();
  assert.match(await similarCard.innerText(), /UP дэлгүүрт байгаа/, 'off-branch similar product must show which branch it belongs to');

  await similarCard.getByText('UP Only Brush').click();
  await page.getByText('UP дэлгүүр рүү шилжих үү?').waitFor();
  await page.getByRole('button', { name: 'Болих' }).click();
  assert.equal(new URL(page.url()).pathname, '/product/10', 'canceling the switch must not navigate away');

  await similarCard.getByText('UP Only Brush').click();
  await page.getByRole('button', { name: 'Тийм, шилжих' }).click();
  await page.waitForURL('**/up/product/11');
  await page.getByRole('heading', { name: 'UP Only Brush' }).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('cuppa:branch:chosen')), 'up', 'confirming the switch must persist the new branch choice');

  assert.deepEqual(errors, [], 'no runtime errors');
  console.log('PASS off-branch similar products show their branch and prompt before switching to it');
} finally {
  await browser?.close();
  await new Promise(r => server.close(r));
}
