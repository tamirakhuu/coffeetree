import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { chromium } from 'playwright';
import { tmpdir } from 'node:os';
import { CUPPA_CATEGORY_IDS } from '../src/data/branchCatalog.js';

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
  const product = { id: 1, name: 'Test Coffee', category_id: 1, brand_id: 1, subcategory: 'Beans', origin: 'Mongolia', tag: 'бестселлэр', images: ['/cuppa-logo.png'], unit_label: '250g', unit_price: 20000, warehouse_unit_stock: 10, web_unit_stock: 10, box_label: 'Box', box_price: 100000, box_per_box: 6, warehouse_box_stock: 5, web_box_stock: 5 };
  const upProduct = { ...product, id: 2, name: 'Test Tea', category_id: 9, brand_id: 3, tag: 'бестселлэр' };
  const categories = [{ id: 1, name: 'Кофе', icon: 'CoffeeBean' }, { id: 9, name: 'Цай/Цайны хэрэгсэл', icon: 'CoffeeBean' }];
  const brands = [{ id: 1, name: 'Test Brand' }, { id: 3, name: 'Tea Brand' }];
  const products = [product, upProduct];
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === base) return route.continue();
    if (url.hostname.endsWith('supabase.co')) {
      const table = url.pathname.split('/').at(-1);
      const data = { categories, subcategories: [{ category_id: 1, name: 'Beans' }], brands, products }[table] || [];
      return route.fulfill({ json: data });
    }
    return route.abort();
  });
  await context.routeWebSocket('**/*.supabase.co/**', ws => ws.close());
  await context.addInitScript(() => {
    if (!localStorage.getItem('cuppa:cart:guest')) localStorage.setItem('cuppa:cart:guest', JSON.stringify([{ productId: 1, optionType: 'unit', qty: 2 }]));
    localStorage.setItem('cuppa:wishlist:guest', '[1]');
    localStorage.setItem('cuppa:branch:chosen', 'cuppa');
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const chunks = [];
  page.on('request', req => { if (req.url().endsWith('.js')) chunks.push(req.url()); });
  const routes = ['/', '/up', '/yarmag', '/category/1', '/brand/test-brand', '/product/1', '/product/2', '/search?q=Test', '/wishlist', '/checkout', '/payment', '/confirmation', '/training', '/training-status', '/about', '/bestseller', '/new', '/discount', '/order-status', '/privacy', '/terms'];
  for (const path of routes) {
    await page.goto(base + path);
    await page.locator('main').waitFor();
    await page.getByRole('status').waitFor({ state: 'hidden' });
    assert.equal(await page.getByRole('alert').count(), 0, `Error boundary on ${path}`);
    assert.ok((await page.locator('main').innerText()).trim(), `Empty page on ${path}`);
    assert.deepEqual(errors, [], `Runtime errors on ${path}`);
    if (path === '/product/1') assert.equal(await page.locator('.cuppa-product-size').count(), 0);
    if (path === '/up') {
      assert.ok((await page.locator('main').innerText()).includes('Test Tea'), 'UP branch must show the UP product');
      assert.ok(!(await page.locator('main').innerText()).includes('Test Coffee'), 'UP branch must not show the CUPPA product');
    }
    if (path === '/yarmag') {
      assert.ok((await page.locator('main').innerText()).includes('Test Coffee'), 'Yarmag branch must show the Pomona(brand_id=1) product');
      assert.ok(!(await page.locator('main').innerText()).includes('Test Tea'), 'Yarmag branch must not show the non-Pomona UP product');
    }
    if (path === '/product/2') {
      assert.ok((await page.locator('main').innerText()).includes('Test Tea'), 'Product detail must render regardless of current branch');
    }
    if (path === '/') {
      assert.ok(chunks.some(url => url.includes('/Home-')));
      assert.ok(!chunks.some(url => /\/(Checkout|TrainingPage|ProductDetail)-/.test(url)), 'Unvisited pages loaded eagerly');
    }
    console.log(`PASS ${path}`);
  }
  await page.route('**/WishlistPage-*.js', async route => {
    await new Promise(r => setTimeout(r, 700));
    await route.continue();
  });
  await page.goto(base + '/no-such-page');
  await page.getByText('Таны хайсан хуудас олдсонгүй.').waitFor();
  await page.goto(base + '/product/1');
  await page.locator('main h1').waitFor();
  await page.locator('header button').filter({ has: page.locator('svg.lucide-heart') }).click();
  await page.waitForURL('**/wishlist');
  await page.locator('header').waitFor({ state: 'visible' });
  await page.getByRole('status').waitFor({ state: 'hidden' });
  await page.goBack();
  await page.waitForURL('**/product/1');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('cuppa:cart:guest'))[0].qty), 2);
  assert.deepEqual(errors, []);
  console.log('PASS lazy chunks, navigation, history and cart persistence');

  await page.route('**/rest/v1/rpc/submit_order', route => route.fulfill({ json: { orderNumber: 'TEST-1001', subtotal: 40000, deliveryFee: 0 } }));
  await page.route('**/functions/v1/qpay-create-invoice', route => route.fulfill({ json: { invoiceId: 'test-invoice', qrText: 'test', urls: [], demo: true } }));
  let paid = false;
  await page.route('**/functions/v1/qpay-check-payment', route => route.fulfill({ json: { paid, paidAmount: paid ? 40000 : 0 } }));
  await page.goto(base + '/checkout');
  await page.getByPlaceholder('Хүлээн авагчийн нэр').fill('Test Customer');
  await page.getByPlaceholder('Утасны дугаар', { exact: true }).fill('99112233');
  await page.getByRole('button', { name: 'Очиж авах(Саруул зах)', exact: true }).click();
  await page.getByRole('button', { name: 'Хувь хүн', exact: true }).click();
  await page.getByRole('button', { name: 'Баталгаажуулах', exact: true }).click();
  await page.getByText('Онлайнаар захиалсан барааг буцаах боломжгүй', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'Төлбөр төлөх', exact: true }).click();
  await page.waitForURL('**/payment');
  await page.getByRole('heading', { name: 'QPay-ээр төлөх' }).waitFor();
  assert.ok((await page.locator('main').innerText()).includes('TEST-1001'));
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('cuppa:cart:guest'))), []);
  paid = true;
  await page.waitForURL('**/confirmation');
  await page.getByRole('heading', { name: 'Төлбөр төлөлт амжилттай!' }).waitFor();
  assert.ok((await page.locator('main').innerText()).includes('TEST-1001'));
  assert.deepEqual(errors, []);
  console.log('PASS checkout, payment polling and confirmation state');

  paid = false;
  let deliveryPayload;
  await page.route('https://*.tile.openstreetmap.org/**', route => route.abort());
  await page.route('**/rest/v1/rpc/submit_order', route => {
    deliveryPayload = route.request().postDataJSON();
    return route.fulfill({ json: { orderNumber: 'TEST-DELIVERY-1', subtotal: 40000, deliveryFee: 15000 } });
  });
  await page.evaluate(() => localStorage.setItem('cuppa:cart:guest', JSON.stringify([{ productId: 1, optionType: 'unit', qty: 2 }])));
  await page.goto(base + '/checkout');
  await page.getByPlaceholder('Хүлээн авагчийн нэр').fill('Delivery Test');
  await page.getByPlaceholder('Утасны дугаар', { exact: true }).fill('99112233');
  await page.getByRole('button', { name: 'Хүргүүлэх/Орон нутгийн унаанд' }).click();
  await page.getByPlaceholder('Дэлгэрэнгүй хаяг').fill('Тест хороолол, 1-р байр');
  await page.locator('select').selectOption('Баянзүрх');
  await page.getByPlaceholder('Хороо №').fill('5');
  await page.locator('.leaflet-container').waitFor();
  await page.locator('.leaflet-container').click({ position: { x: 100, y: 80 } });
  await page.getByText(/📍/).waitFor();
  await page.getByRole('button', { name: 'Хувь хүн', exact: true }).click();
  await page.getByRole('button', { name: 'Баталгаажуулах', exact: true }).click();
  await page.getByText('Баянзүрх, 5-р хороо').waitFor();
  await page.getByText('Газрын зураг дээр тэмдэглэсэн').waitFor();
  await page.getByRole('button', { name: 'Төлбөр төлөх', exact: true }).click();
  await page.waitForURL('**/payment');
  assert.equal(deliveryPayload.p_district, 'Баянзүрх');
  assert.equal(deliveryPayload.p_khoroo, '5');
  assert.ok(typeof deliveryPayload.p_location_lat === 'number');
  assert.ok(typeof deliveryPayload.p_location_lng === 'number');
  assert.deepEqual(errors, []);
  console.log('PASS delivery checkout: district/khoroo select and map pin submit through to submit_order');

  const names = ['Кофе', 'Сироп', 'Соус', 'Нунтаг', 'Smoothie / Base', 'Ade / Pulp', 'Цэцэг, Жимс', 'Нэг удаагийн хэрэгсэл'];
  await page.route('**/rest/v1/categories?*', route => route.fulfill({ json: names.map((name, i) => ({ id: CUPPA_CATEGORY_IDS[i], name, icon: 'CoffeeBean' })) }));
  await page.route('**/rest/v1/products?*', route => route.fulfill({ json: [
    { ...product, size: '750 мл', tag: 'бестселлэр', name: 'CUPPA Coffee', unit_original_price: 25000, images: ['/cuppa-logo.png'], discount_ends_at: '2099-01-01T00:00:00Z' },
    { ...product, id: 2, tag: 'бестселлэр', name: 'CUPPA Blend', images: ['/cuppa-logo.png'] },
    { ...product, id: 3 }, { ...product, id: 4, tag: 'шинэ' },
    { ...product, id: 5, tag: 'хямдралтай', name: 'CUPPA Хямдрал', unit_original_price: 30000, discount_ends_at: '2099-01-01T00:00:00Z' },
  ] }));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base);
  await page.locator('.home-hero h1').waitFor();
  assert.equal(await page.locator('.home-category-photo-card').count(), CUPPA_CATEGORY_IDS.length);
  assert.equal(await page.locator('.home-category-carousel').evaluate(el => getComputedStyle(el).display), 'flex');
  const desktopCardWidth = await page.locator('.home-category-photo-card').first().evaluate(el => el.getBoundingClientRect().width);
  assert.ok(desktopCardWidth > 200, `expected desktop category card width >200px, got ${desktopCardWidth}`);
  await page.getByRole('button', { name: 'Дараах бараа', exact: true }).click();
  assert.equal(await page.locator('.home-hero h1').innerText(), 'CUPPA Coffee');
  await page.getByRole('button', { name: 'Өмнөх бараа', exact: true }).click();
  assert.equal(await page.locator('.home-hero h1').innerText(), 'CUPPA Blend');
  await page.getByRole('button', { name: 'Слайд 2', exact: true }).click();
  assert.ok(!(await page.locator('.home-price').innerText()).includes('%'));
  assert.equal(await page.locator('.home-side-product').count(), 2);
  assert.equal(await page.getByRole('button', { name: /Слайд түр зогсоох|Слайд үргэлжлүүлэх/ }).count(), 0);
  await page.screenshot({ path: resolve(tmpdir(), 'cuppa-home-desktop.png'), fullPage: true });
  for (const width of [820, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const cardWidth = await page.locator('.home-category-photo-card').first().evaluate(el => el.getBoundingClientRect().width);
    assert.ok(width > 720 ? cardWidth > 200 : cardWidth < 200, `unexpected category card width ${cardWidth} at viewport ${width}`);
    assert.ok(await page.locator('.home-page').evaluate(el => el.scrollWidth <= el.clientWidth + 1), `Home overflow at ${width}px`);
    if (width === 390) await page.screenshot({ path: resolve(tmpdir(), 'cuppa-home-mobile.png'), fullPage: true });
  }
  const discountSection = page.locator('section[aria-labelledby="home-discounts"]');
  await discountSection.getByText('CUPPA Хямдрал').waitFor();
  const discountCardText = await discountSection.innerText();
  assert.ok(discountCardText.includes('Дуусахад'), 'expected discount countdown text in Хямдралтай бараанууд rail');
  assert.ok(discountCardText.includes('20,000₮'), 'expected discounted price in Хямдралтай бараанууд rail');
  assert.ok(discountCardText.includes('30,000₮'), 'expected original price in Хямдралтай бараанууд rail');

  await page.getByRole('button', { name: 'Бүгдийг үзэх', exact: true }).first().click();
  await page.waitForURL('**/bestseller');
  await page.goBack();
  await page.getByRole('button', { name: 'CUPPA Coffee үзэх', exact: true }).click();
  await page.waitForURL('**/product/1');
  await page.locator('.cuppa-product-size').waitFor();
  assert.equal(await page.locator('.cuppa-product-size').innerText(), 'Хэмжээ: 750 мл');
  await page.goBack();
  await page.locator('.home-category-photo-card').first().hover();
  await page.getByRole('button', { name: 'Бүгд', exact: true }).click();
  await page.waitForURL('**/category/1');
  await page.goBack();
  assert.deepEqual(errors, []);
  console.log('PASS homepage slides, category carousel widths, mobile overflow and navigation');
  const coffeeSizes = {
    size_1kg: { price: 100000, stock: 2 },
    size_250g: { price: 34000, stock: 5 },
  };
  await page.route('**/rest/v1/products?*', route => route.fulfill({ json: [{ ...product, coffee_sizes: coffeeSizes }] }));
  await page.evaluate(() => localStorage.setItem('cuppa:cart:guest', '[]'));
  await page.goto(base + '/product/1');
  await page.getByText('Хэмжээ сонгох', { exact: true }).waitFor();
  await page.getByRole('button', { name: /^1кг/ }).click();
  await page.getByRole('button', { name: /Сагслах/ }).click();
  await page.getByRole('button', { name: /^250гр/ }).click();
  assert.match(await page.locator('main').innerText(), /Нөөцөд: 5 ширхэг/);
  await page.getByRole('button', { name: /Сагслах/ }).click();
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('cuppa:cart:guest')).map(i => [i.optionType, i.qty])), [['size_1kg', 1], ['size_250g', 1]]);
  await page.goto(base + '/checkout');
  assert.match(await page.locator('main').innerText(), /Test Coffee · 1кг/);
  assert.match(await page.locator('main').innerText(), /Test Coffee · 250гр/);
  let sizeOrder;
  await page.route('**/rest/v1/rpc/submit_order', route => {
    sizeOrder = route.request().postDataJSON();
    return route.fulfill({ json: { orderNumber: 'SIZE-1001', subtotal: 134000, deliveryFee: 0 } });
  });
  await page.getByPlaceholder('Хүлээн авагчийн нэр').fill('Size Customer');
  await page.getByPlaceholder('Утасны дугаар', { exact: true }).fill('99112233');
  await page.getByRole('button', { name: 'Очиж авах(Саруул зах)', exact: true }).click();
  await page.getByRole('button', { name: 'Хувь хүн', exact: true }).click();
  await page.getByRole('button', { name: 'Баталгаажуулах', exact: true }).click();
  await page.getByRole('button', { name: 'Төлбөр төлөх', exact: true }).click();
  await page.waitForURL('**/payment');
  assert.deepEqual(sizeOrder.p_items.map(i => i.option_type), ['size_1kg', 'size_250g']);
  coffeeSizes.size_1kg.stock = 0;
  await page.goto(base + '/product/1');
  await page.getByText('Хэмжээ сонгох', { exact: true }).waitFor();
  await page.getByText('Бараа дууссан байна', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: /Сагслах/ }).count(), 0);
  await page.getByRole('button', { name: /^250гр/ }).click();
  assert.equal(await page.getByRole('button', { name: /Сагслах/ }).isEnabled(), true);
  assert.deepEqual(errors, []);
  console.log('PASS size selection, separate cart lines, checkout labels, RPC options and independent sold-out states');

  const hotCup = { ...product, category_id: 19, subcategory: 'Халуун ундааны аяга', lid_options: { 'Хар': true, 'Цагаан': false } };
  await page.route('**/rest/v1/products?*', route => route.fulfill({ json: [hotCup] }));
  await page.evaluate(() => localStorage.setItem('cuppa:cart:guest', '[]'));
  await page.goto(base + '/product/1');
  await page.locator('main h1').waitFor();
  assert.equal(await page.getByText('Тагаа сонгоно уу', { exact: true }).count(), 0, 'prompt is not shown before clicking add-to-cart');
  await page.getByRole('button', { name: /Сагслах/ }).click();
  await page.getByText('Тагаа сонгоно уу', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Хар', exact: true }).count(), 1, 'only the enabled tag is offered');
  assert.equal(await page.getByRole('button', { name: 'Цагаан', exact: true }).count(), 0, 'disabled tag is not offered');
  await page.getByRole('button', { name: 'Хар', exact: true }).click();
  assert.equal(await page.getByText('Тагаа сонгоно уу', { exact: true }).count(), 0, 'prompt closes after choosing a tag');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('cuppa:cart:guest')).map(i => i.note)), ['Таг: Хар']);
  console.log('PASS hot cup: Сагслах opens a tag prompt instead of adding with a silent default, and only enabled tags are offered');

  const coldCup = { ...product, category_id: 19, subcategory: 'Хүйтэн ундааны аяга', lid_options: null };
  await page.route('**/rest/v1/products?*', route => route.fulfill({ json: [coldCup] }));
  await page.evaluate(() => localStorage.setItem('cuppa:cart:guest', '[]'));
  await page.goto(base + '/product/1');
  await page.locator('main h1').waitFor();
  await page.getByRole('button', { name: /Сагслах/ }).click();
  await page.getByText('Тагаа сонгоно уу', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Хавтгай', exact: true }).count(), 1);
  assert.equal(await page.getByRole('button', { name: 'Бөмбгөр', exact: true }).count(), 1);
  await page.getByRole('button', { name: 'Бөмбгөр', exact: true }).click();
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('cuppa:cart:guest')).map(i => i.note)), ['Таг: Бөмбгөр']);
  console.log('PASS cold cup: no lid_options set still defaults to both tags offered in the prompt');

  const soruul = { ...product, category_id: 19, subcategory: 'Соруул', lid_options: null };
  await page.route('**/rest/v1/products?*', route => route.fulfill({ json: [soruul] }));
  await page.evaluate(() => localStorage.setItem('cuppa:cart:guest', '[]'));
  await page.goto(base + '/product/1');
  await page.locator('main h1').waitFor();
  await page.getByRole('button', { name: /Сагслах/ }).click();
  assert.equal(await page.getByText('Тагаа сонгоно уу', { exact: true }).count(), 0, 'non-cup product adds straight to cart, no prompt');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('cuppa:cart:guest')).length), 1);
  assert.deepEqual(errors, []);
  console.log('PASS non-cup product: Сагслах adds directly with no tag prompt');

  const color = (label, stock) => ({ label, price: 15000, stock, bulk_qty: null, bulk_price: null });
  const colorCup = { ...product, category_id: 19, subcategory: 'Шаазан аяга', images: ['/cuppa-logo.png?green', '/cuppa-logo.png?brown', '/cuppa-logo.png?white', '/cuppa-logo.png?black'],
    powder_sizes: { variant_a: color('Цагаан', 4), variant_b: color('Бор', 3), variant_c: color('Хар 60гр', 0), variant_d: color('Ногоон', 5) } };
  await page.route('**/rest/v1/products?*', route => route.fulfill({ json: [colorCup] }));
  await page.evaluate(() => localStorage.setItem('cuppa:cart:guest', '[]'));
  await page.goto(base + '/product/1');
  await page.getByText('Өнгө сонгох', { exact: true }).waitFor();
  assert.deepEqual(await page.getByRole('button', { name: /^(Ногоон|Хар|Бор|Цагаан)/ }).evaluateAll(els => els.map(el => el.innerText.split(String.fromCharCode(10))[0].toLowerCase())), ['ногоон', 'бор', 'цагаан', 'хар 60гр']);
  for (const label of Object.values(colorCup.powder_sizes)) if (!label.label.includes(' ')) label.label += ' 330гр';
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.reload();
    await page.getByText('Өнгө сонгох', { exact: true }).waitFor();
    // layout widths, not getBoundingClientRect: the page-enter animation scales rects
    const used = await page.locator('.cuppa-detail-info').evaluate(el => Math.max(el.offsetWidth, el.scrollWidth));
    assert.ok(used <= width - 40, `colour buttons overflow at ${width}px: ${used}`);
  }
  const mainImage = page.locator('.cuppa-detail-grid img').first();
  await page.getByRole('button', { name: /^Хар/ }).click();
  assert.match(await mainImage.getAttribute('src'), /black/);
  await page.getByText('Бараа дууссан байна', { exact: true }).waitFor();
  await page.getByRole('button', { name: /^Бор/ }).click();
  assert.match(await mainImage.getAttribute('src'), /brown/);
  await page.getByRole('button', { name: /Сагслах/ }).click();
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('cuppa:cart:guest')).map(i => i.optionType)), ['variant_b']);
  await page.goto(base + '/checkout');
  assert.match(await page.locator('main').innerText(), /Test Coffee · Бор 330гр/);
  assert.deepEqual(errors, []);
  console.log('PASS colour cup: fixed colour order, photo follows colour, per-colour stock and cart label');

  await page.route('**/rest/v1/products?*', route => route.fulfill({ json: [{ ...product, category_id: 19, subcategory: 'Хүйтэн ундааны аяга', web_unit_stock: 300, bulk_qty: 10, bulk_unit_price: 4000 }] }));
  await page.goto(base + '/product/1');
  await page.getByText('Нөөцөд:').waitFor();
  assert.match(await page.locator('main').innerText(), /Нөөцөд: 300 боодол байна/);
  assert.match(await page.locator('main').innerText(), /10 болон түүнээс дээш боодол авбал/);
  assert.deepEqual(errors, []);
  console.log('PASS disposables show stock in packs (боодол), other products keep pieces');

  const menuDays = [
    { training_date: '2099-06-06', remaining_seats: 0 },
    { training_date: '2099-06-07', remaining_seats: 3 },
    { training_date: '2099-06-13', remaining_seats: 5 },
  ];
  const baristaDays = [{ training_date: '2099-06-09', remaining_seats: 2 }];
  await page.route('**/rest/v1/training_sessions?*', route =>
    route.fulfill({ json: route.request().url().includes('training_type=eq.barista') ? baristaDays : menuDays }));
  let registrations = 0, trainingPayload;
  await page.route('**/rest/v1/rpc/register_scheduled_training', route => {
    registrations++; trainingPayload = route.request().postDataJSON();
    return route.fulfill({ json: 444 });
  });
  await page.goto(base + '/training');
  await page.getByRole('heading', { name: '1 Өдрийн Меню сургалт' }).waitFor();
  await page.getByRole('heading', { name: '7 Хоногийн Бариста сургалт' }).waitFor();
  await page.getByRole('button', { name: 'Өдрөө сонгох' }).first().click();
  await page.locator('[data-training-date="2099-06-07"]').waitFor();
  const soldOutTile = page.locator('[data-training-date="2099-06-06"]');
  assert.equal(await soldOutTile.isDisabled(), true);
  assert.match(await soldOutTile.innerText(), /Бямба/);
  assert.match(await soldOutTile.innerText(), /Дүүрсэн/);
  const defaultTile = page.locator('[data-training-date="2099-06-07"]');
  assert.equal(await defaultTile.getAttribute('aria-pressed'), 'true');
  assert.match(await defaultTile.innerText(), /Ням/);
  assert.match(await defaultTile.innerText(), /3 сул суудал/);
  await page.locator('[data-training-date="2099-06-13"]').click();
  await page.getByPlaceholder('Нэр', { exact: true }).fill('Training Test');
  await page.getByPlaceholder('Утасны дугаар', { exact: true }).fill('99112233');
  await page.getByRole('button', { name: 'Бүртгүүлэх', exact: true }).click();
  await page.getByRole('heading', { name: 'Бүртгэл амжилттай!' }).waitFor();
  assert.equal(registrations, 1);
  assert.equal(trainingPayload.p_training_date, '2099-06-13');
  assert.equal(trainingPayload.p_training_type, 'menu');
  assert.ok(trainingPayload.p_request_id);
  menuDays.length = 0;
  await page.goto(base + '/training');
  await page.getByRole('button', { name: 'Өдрөө сонгох' }).first().click();
  await page.getByText('Одоогоор сургалтын өдөр зарлагдаагүй байна.', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Бүртгүүлэх', exact: true }).isDisabled(), true);
  menuDays.push({ training_date: '2099-06-07', remaining_seats: 3 });

  await page.goto(base + '/training');
  await page.getByRole('button', { name: 'Өдрөө сонгох' }).first().click();
  await page.getByPlaceholder('Нэр', { exact: true }).fill('Leftover');
  await page.getByPlaceholder('Утасны дугаар', { exact: true }).fill('99110000');
  await page.getByRole('button', { name: '← Буцах' }).click();
  await page.getByRole('heading', { name: '7 Хоногийн Бариста сургалт' }).waitFor();
  await page.getByRole('button', { name: 'Өдрөө сонгох' }).nth(1).click();
  await page.getByText('650,000').waitFor();
  assert.equal(await page.getByPlaceholder('Нэр', { exact: true }).inputValue(), '', 'Switching course after a partial fill starts the new course\'s form empty');
  await page.locator('[data-training-date="2099-06-09"]').click();
  await page.getByPlaceholder('Нэр', { exact: true }).fill('Barista Test');
  await page.getByPlaceholder('Утасны дугаар', { exact: true }).fill('99112244');
  await page.getByRole('button', { name: 'Бүртгүүлэх', exact: true }).click();
  await page.getByRole('heading', { name: 'Бүртгэл амжилттай!' }).waitFor();
  assert.equal(registrations, 2);
  assert.equal(trainingPayload.p_training_date, '2099-06-09');
  assert.equal(trainingPayload.p_training_type, 'barista');
  assert.deepEqual(errors, []);
  console.log('PASS training overview (two courses) drills into a per-course schedule picker, sold-out/empty schedule and no-payment registration');

  await page.goto(base + '/training');
  await page.getByRole('button', { name: 'Өдрөө сонгох' }).first().click();
  await page.locator('[data-training-date="2099-06-07"]').waitFor();
  await page.getByRole('button', { name: '← Буцах' }).click();
  await page.getByRole('button', { name: 'Өдрөө сонгох' }).first().click();
  await page.locator('[data-training-date="2099-06-07"]').waitFor({ timeout: 2000 });
  assert.deepEqual(errors, []);
  console.log('PASS re-entering the same course after going back shows its already-loaded schedule immediately, not stuck loading');

  await page.route('**/rest/v1/rpc/lookup_training_by_phone', route => route.fulfill({ json: [
    { id: 1, name: 'Barista Test', trainingDate: '2099-06-09', paymentStatus: 'confirmed', trainingType: 'barista' },
  ] }));
  await page.goto(base + '/training-status');
  await page.getByPlaceholder('Утасны дугаар').fill('99112244');
  await page.locator('form').getByRole('button', { name: 'Хайх' }).click();
  await page.getByText('Бариста сургалт', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS training status lookup shows the course type per registration');
  console.log(`Screenshots: ${resolve(tmpdir(), 'cuppa-home-desktop.png')}, ${resolve(tmpdir(), 'cuppa-home-mobile.png')}`);
} finally {
  await browser?.close();
  await new Promise(r => server.close(r));
}
