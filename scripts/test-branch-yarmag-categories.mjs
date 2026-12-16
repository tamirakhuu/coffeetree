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
  const pomonaCoffee = { id: 1, name: 'Pomona Coffee', category_id: 1, brand_id: 1, subcategory: 'Beans', origin: 'Mongolia', tag: null, images: ['/cuppa-logo.png'], unit_label: '250g', unit_price: 20000, warehouse_unit_stock: 10, web_unit_stock: 10 };
  const otherCoffee = { ...pomonaCoffee, id: 2, name: 'Other Coffee', brand_id: 9 };
  const pomonaPulp = { ...pomonaCoffee, id: 3, name: 'Pomona Pulp', category_id: 21 };
  const categories = [{ id: 1, name: 'Кофе', icon: 'CoffeeBean' }, { id: 21, name: 'Ade / Pulp', icon: 'CoffeeBean' }];
  const brands = [{ id: 1, name: 'Pomona' }, { id: 9, name: 'Other Brand' }];
  const products = [pomonaCoffee, otherCoffee, pomonaPulp];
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

  await page.goto(base + '/yarmag');
  await page.evaluate(() => localStorage.setItem('cuppa:branch:chosen', 'yarmag'));

  // The Яармаг homepage must show its own category tiles (Pomona's stocked categories), not an empty carousel.
  const categoryCarousel = page.locator('.home-category-carousel');
  await categoryCarousel.waitFor();
  const carouselText = await categoryCarousel.innerText();
  assert.match(carouselText, /Кофе/, 'Яармаг category carousel must list Кофе');
  assert.match(carouselText, /Ade \/ Pulp/, 'Яармаг category carousel must list Ade / Pulp');

  // Drilling into a Яармаг category must show only Pomona's products in it, not other brands'.
  await page.goto(base + '/yarmag/category/1');
  await page.locator('main').waitFor();
  const categoryPageText = await page.locator('main').innerText();
  assert.ok(!categoryPageText.includes('Ангилал олдсонгүй'), 'Яармаг category page must not 404 for a Pomona-stocked category');
  assert.match(categoryPageText, /Pomona Coffee/, 'Яармаг category page must show the Pomona product in that category');
  assert.ok(!categoryPageText.includes('Other Coffee'), 'Яармаг category page must not show a non-Pomona brand\'s product');

  assert.deepEqual(errors, [], 'no runtime errors');
  console.log('PASS Яармаг homepage and category pages show Pomona-stocked categories');
} finally {
  await browser?.close();
  await new Promise(r => server.close(r));
}
