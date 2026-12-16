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
  const categories = [{ id: 1, name: 'Кофе', icon: 'CoffeeBean' }, { id: 9, name: 'Цай/Цайны хэрэгсэл', icon: 'CoffeeBean' }];
  const brands = [{ id: 1, name: 'Test Brand' }, { id: 3, name: 'Tea Brand' }];
  const products = [cuppaProduct, upProduct];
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
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base + '/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'UP сонгох' }).click();
  await page.waitForURL('**/up');
  assert.equal(await page.evaluate(() => localStorage.getItem('cuppa:branch:chosen')), 'up');

  await page.goto(base + '/');
  await page.locator('main').waitFor();
  assert.equal(await page.getByRole('button', { name: 'UP сонгох' }).count(), 0, 'splash must not reappear once a branch was chosen');

  await page.goto(base + '/up');
  await page.locator('main').waitFor();
  await page.getByRole('button', { name: 'Салбар сэлгэх' }).click();
  await page.getByRole('button', { name: 'CUPPA Яармаг', exact: true }).click();
  await page.waitForURL('**/yarmag');

  await page.goto(base + '/yarmag/product/1');
  await page.locator('main h1').waitFor();
  await page.getByRole('button', { name: /Сагслах/ }).click();
  assert.notEqual(await page.evaluate(() => localStorage.getItem('cuppa:cart:guest:yarmag')), null, 'product add must land in the yarmag-scoped cart');

  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Салбар сэлгэх' }).click();
  await page.getByRole('button', { name: 'CUPPA', exact: true }).click();
  await page.waitForTimeout(200);
  assert.ok(page.url().includes('/yarmag'), 'cancelling the switch-branch confirm must not navigate away');
  assert.notEqual(await page.evaluate(() => localStorage.getItem('cuppa:cart:guest:yarmag')), null, 'cart must survive a cancelled branch switch');
  assert.deepEqual(errors, [], 'no runtime errors');

  console.log('PASS branch selector splash and switcher');
} finally {
  await browser?.close();
  await new Promise(r => server.close(r));
}
