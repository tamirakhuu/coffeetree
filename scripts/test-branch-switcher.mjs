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
  const base = `http://127.0.0.1:${server.address().port}`;
  const cuppaProduct = { id: 1, name: 'Test Coffee', category_id: 1, brand_id: 1, subcategory: 'Beans', origin: 'Mongolia', tag: 'бестселлэр', images: ['/cuppa-logo.png'], unit_label: '250g', unit_price: 20000, warehouse_unit_stock: 10, web_unit_stock: 10 };
  const upProduct = { ...cuppaProduct, id: 2, name: 'Test Tea', category_id: 9, brand_id: 3 };
  const categories = [{ id: 1, name: 'Кофе', icon: 'CoffeeBean' }, { id: 9, name: 'Цай/Цайны хэрэгсэл', icon: 'CoffeeBean' }];
  const brands = [{ id: 1, name: 'Test Brand' }, { id: 3, name: 'Tea Brand' }];
  const products = [cuppaProduct, upProduct];
  const mockRoute = async (context) => {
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
  };

  // --- Desktop: header shows the switcher; switching is non-blocking (no confirm dialog) and toasts. ---
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await mockRoute(context);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    let dialogFired = false;
    page.on('dialog', d => { dialogFired = true; d.dismiss(); });

    await page.goto(base + '/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.getByRole('button', { name: 'UP сонгох' }).click();
    await page.waitForURL('**/up');

    const switcher = page.getByRole('button', { name: 'Салбар сэлгэх' });
    assert.equal(await switcher.isVisible(), true, 'desktop header must show the branch switcher');

    await page.goto(base + '/up/product/2');
    await page.locator('main h1').waitFor();
    await page.getByRole('button', { name: /Сагслах/ }).click();
    assert.notEqual(await page.evaluate(() => localStorage.getItem('cuppa:cart:guest:up')), null, 'product must land in the UP-scoped cart');

    await switcher.click();
    await page.getByRole('button', { name: 'CUPPA Яармаг', exact: true }).click();
    await page.waitForURL('**/yarmag');
    assert.equal(dialogFired, false, 'switching branch must not show a blocking confirm dialog, even with items already in the cart');
    await page.getByText('CUPPA Яармаг дэлгүүр рүү шиллээ').waitFor();

    assert.notEqual(await page.evaluate(() => localStorage.getItem('cuppa:cart:guest:up')), null, 'UP cart must survive switching away to another branch');

    assert.deepEqual(errors, [], 'no runtime errors');
    await context.close();
    console.log('PASS desktop header branch switcher: visible, non-blocking, toasts, preserves per-branch carts');
  }

  // --- Mobile: header switcher is hidden; the drawer offers the same switch instead. ---
  {
    const context = await browser.newContext({ viewport: { width: 375, height: 800 } });
    await mockRoute(context);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));

    await page.goto(base + '/up');
    await page.evaluate(() => localStorage.setItem('cuppa:branch:chosen', 'up'));
    await page.reload();
    await page.locator('main').waitFor();

    assert.equal(await page.getByRole('button', { name: 'Салбар сэлгэх' }).isVisible(), false, 'header branch switcher must be hidden on mobile');

    await page.getByRole('button', { name: 'Цэс' }).click();
    const drawer = page.getByRole('dialog', { name: 'Үндсэн цэс' });
    await drawer.waitFor();
    const cuppaRow = drawer.getByRole('button', { name: 'CUPPA', exact: true });
    await cuppaRow.click();
    await page.waitForURL(url => new URL(url).pathname === '/');
    await page.getByText('CUPPA дэлгүүр рүү шиллээ').waitFor();
    assert.equal(await drawer.isVisible(), false, 'drawer must close after switching branch');

    assert.deepEqual(errors, [], 'no runtime errors');
    await context.close();
    console.log('PASS mobile drawer offers the branch switch instead of the header');
  }
} finally {
  await browser?.close();
  await new Promise(r => server.close(r));
}
