import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const html = await readFile('public/admin-panel.html', 'utf8');
const formCode = html.slice(html.indexOf('function productFormHtml('), html.indexOf('function confirmDeleteProduct('));
const dateCode = html.slice(html.indexOf('function toLocalDatetimeInput('), html.indexOf('async function checkAuth('));
const escapeCode = html.slice(html.indexOf('function escapeHtml('), html.indexOf('function formatMnDate('));
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setContent('<div id="form"></div><div id="modalFoot"><button class="btn-primary">Save</button></div>');
  await page.addScriptTag({ content: `
    if (typeof crypto.randomUUID !== 'function') { let _uid = 0; crypto.randomUUID = () => 'test-uuid-' + (_uid++); }
    let productImages = [], saved = [];
    let brands = [{ id: 1, name: 'Brand' }];
    const brandNameDatalist = () => '';
    async function resolveBrandId(name) { return name ? 1 : null; }
    const categoryOptions = () => '<option value="1">Category</option>';
    const subOptionsDatalist = () => '';
    const imagesSectionHtml = () => '';
    const toast = () => {}, closeModal = () => {}, loadAll = async () => {};
    const sb = { from: () => ({
      insert: row => ({ select: async () => { saved.push(row); return { data: [row], error: null }; } }),
      update: row => { saved.push(row); const query = { eq: () => query, is: () => query, select: async () => ({ data: [row], error: null }) }; return query; },
    }) };
    ${dateCode}
    ${escapeCode}
    ${formCode}
    function mount(product = {}) { document.getElementById('form').innerHTML = productFormHtml({ name: 'Test', unit_price: 500, ...product }); }
    mount();
  ` });

  assert.equal(await page.locator('#pf-extra-branch').count(), 1);
  assert.deepEqual(await page.locator('#pf-extra-branch option').allTextContents(), ['Нэмэлтээр харуулахгүй', 'CUPPA', 'UP', 'Яармаг']);
  assert.equal(await page.locator('#pf-extra-branch').inputValue(), '', 'no extra branch is pre-selected for a new product');

  await page.selectOption('#pf-extra-branch', 'up');
  await page.evaluate(() => saveProduct(null));
  assert.deepEqual(await page.evaluate(() => saved.at(-1).extra_branches), ['up']);
  console.log('PASS selecting UP saves extra_branches: [\'up\']');

  await page.evaluate(() => mount({ extra_branches: ['yarmag'] }));
  assert.equal(await page.locator('#pf-extra-branch').inputValue(), 'yarmag', 'editing an existing product restores its previously saved extra branch');

  await page.selectOption('#pf-extra-branch', '');
  await page.evaluate(() => saveProduct(10));
  assert.deepEqual(await page.evaluate(() => saved.at(-1).extra_branches), [], 'selecting "none" saves an empty array, not the stale value');
  console.log('PASS selecting "none" clears extra_branches');

  assert.deepEqual(errors, []);
} finally { await browser.close(); }
