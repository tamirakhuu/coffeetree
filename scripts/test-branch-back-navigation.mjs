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
  const upProduct = { id: 2, name: 'Test Tea', category_id: 9, brand_id: 3, tag: 'бестселлэр', images: ['/cuppa-logo.png'], unit_label: '250g', unit_price: 20000, warehouse_unit_stock: 10, web_unit_stock: 10 };
  const categories = [{ id: 9, name: 'Цай/Цайны хэрэгсэл', icon: 'CoffeeBean' }];
  const brands = [{ id: 3, name: 'Tea Brand' }];
  const products = [upProduct];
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
  await page.evaluate(() => localStorage.setItem('cuppa:branch:chosen', 'up'));

  // A direct (no-history) visit to a product page under /up, then Back, must stay in the UP branch.
  await page.goto(base + '/up/product/2');
  await page.locator('main h1').waitFor();
  await page.getByRole('button', { name: 'Буцах' }).click();
  await page.waitForURL(url => new URL(url).pathname === '/up');

  // Privacy/Terms pages (not branch-prefixed) must send "Нүүр" navigation back to the last-chosen branch, not always CUPPA.
  await page.goto(base + '/privacy');
  await page.locator('main').waitFor();
  await page.locator('.cuppa-logo').click();
  await page.waitForURL(url => new URL(url).pathname === '/up');

  assert.deepEqual(errors, [], 'no runtime errors');
  console.log('PASS back/home navigation preserves the current branch prefix');
} finally {
  await browser?.close();
  await new Promise(r => server.close(r));
}
