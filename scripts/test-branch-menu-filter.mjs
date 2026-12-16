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
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + '/');
  await page.evaluate(() => localStorage.setItem('cuppa:branch:chosen', 'cuppa'));
  await page.goto(base + '/');
  await page.locator('main').waitFor();

  await page.getByRole('button', { name: 'Брэнд', exact: true }).click();
  const menu = page.locator('.cuppa-megamenu');
  await menu.waitFor();
  assert.ok((await menu.innerText()).includes('Test Brand'), 'CUPPA brand menu must list a brand with CUPPA products');
  assert.ok(!(await menu.innerText()).includes('Tea Brand'), 'CUPPA brand menu must not list a brand with zero CUPPA products');

  await page.goto(base + '/up');
  await page.locator('main').waitFor();
  await page.getByRole('button', { name: 'Брэнд', exact: true }).click();
  await menu.waitFor();
  assert.ok((await menu.innerText()).includes('Tea Brand'), 'UP brand menu must list a brand with UP products');
  assert.ok(!(await menu.innerText()).includes('Test Brand'), 'UP brand menu must not list a brand with zero UP products');

  assert.deepEqual(errors, [], 'no runtime errors');
  console.log('PASS brand nav menu is filtered to brands with products in the current branch');
} finally {
  await browser?.close();
  await new Promise(r => server.close(r));
}
