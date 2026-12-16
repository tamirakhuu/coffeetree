import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const html = await readFile('public/admin-panel.html', 'utf8');
const ordersCode = html.slice(html.indexOf('function renderOrders('), html.indexOf('function salesReportOrders('));
const brandNameCode = html.slice(html.indexOf('function brandNameForProduct('), html.indexOf('function renderOrders('));
const statusCode = html.slice(html.indexOf('const STATUSES_PICKUP'), html.indexOf('function statusBadge('));
const escapeCode = html.slice(html.indexOf('function escapeHtml('), html.indexOf('function formatMnDate('));
const fmtCode = html.slice(html.indexOf('function fmt('), html.indexOf('function unitWord('));

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setContent('<input id="orderSearch"><div id="orderCount"></div><table><tbody id="orderTable"></tbody></table>');
  await page.addScriptTag({ content: `
    let orders = [
      { order_number: 'CP1', customer_name: 'A', phone: '1', subtotal: 1000, delivery_fee: 0, status: 'pending', receipt_type: 'individual', delivery_method: 'pickup', created_at: new Date().toISOString(), branch: 'cuppa' },
      { order_number: 'CP2', customer_name: 'B', phone: '2', subtotal: 1000, delivery_fee: 0, status: 'pending', receipt_type: 'individual', delivery_method: 'pickup', created_at: new Date().toISOString(), branch: 'up' },
    ];
    let orderItems = [];
    let products = [], brands = [];
    ${escapeCode}
    ${fmtCode}
    ${statusCode}
    ${brandNameCode}
    ${ordersCode}
    renderOrders();
  ` });
  const rows = await page.locator('#orderTable tr').allInnerTexts();
  assert.equal(rows.length, 2);
  assert.ok(!rows[0].includes('UP'), 'CUPPA order must not show a branch badge');
  assert.ok(rows[1].includes('UP'), 'UP order must show a UP branch badge');
  assert.deepEqual(errors, [], 'no runtime errors');
  console.log('PASS admin order list shows branch badge');
} finally {
  await browser.close();
}
