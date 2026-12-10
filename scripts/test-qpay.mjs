// Runs both QPay edge functions in Node with a fake database and a fake QPay.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const env = {
  SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'key', QPAY_BASE_URL: 'https://qpay.test',
  QPAY_CLIENT_ID: 'id', QPAY_CLIENT_SECRET: 'secret', QPAY_INVOICE_CODE: 'CODE',
};
globalThis.Deno = { env: { get: (k) => env[k] } };
const order = { order_number: 'C-1', phone: '99112233', subtotal: 40000, delivery_fee: 0, payment_status: 'unpaid' };
globalThis.createClient = () => ({
  from: () => ({
    select: () => ({ eq: (_, v) => ({ single: async () => ({ data: v === order.order_number ? order : null }) }) }),
    update: (patch) => ({ eq: async () => (Object.assign(order, patch), {}) }),
  }),
});
let paidAmount = 0, tokens = 0, callbackUrl;
globalThis.fetch = async (url, init) => {
  if (url.endsWith('/v2/auth/token')) return Response.json({ access_token: 't', expires_in: Math.floor(Date.now() / 1000) + 86400 * ++tokens });
  if (url.endsWith('/v2/invoice')) {
    callbackUrl = JSON.parse(init.body).callback_url;
    return Response.json({ invoice_id: 'INV-1', qr_text: 'q', qr_image: 'i', urls: [] });
  }
  return Response.json({ paid_amount: paidAmount, rows: paidAmount ? [{ payment_status: 'PAID' }] : [] });
};

const dir = await mkdtemp(join(tmpdir(), 'qpay-'));
async function load(name) {
  const source = (await readFile(`supabase/functions/${name}/index.ts`, 'utf8')).replace(/^import .*$/gm, '');
  const file = join(dir, `${name}.ts`);
  await writeFile(file, `const serve = (h: unknown) => { (globalThis as any).handler = h; };\n${source}`);
  await import(pathToFileURL(file));
  return globalThis.handler;
}
try {
  const create = await load('qpay-create-invoice');
  const check = await load('qpay-check-payment');
  const post = (body) => new Request('https://db.test/f', { method: 'POST', body: JSON.stringify(body) });

  assert.equal((await create(post({ orderNumber: 'C-1', phone: '99112233' }))).status, 200);
  assert.equal(order.qpay_invoice_id, 'INV-1');
  assert.equal(callbackUrl, 'https://db.test/functions/v1/qpay-check-payment?kind=order&ref=C-1');

  paidAmount = 39999;
  await check(new Request(callbackUrl));
  assert.equal(order.payment_status, 'unpaid', 'underpayment must not count');

  assert.equal((await check(post({ invoiceId: 'OTHER', orderNumber: 'C-1' }))).status, 403);

  paidAmount = 40000;
  const res = await check(new Request(callbackUrl)); // QPay calls back with no body and no key
  assert.equal(await res.text(), 'SUCCESS');
  assert.equal(order.payment_status, 'paid');

  const before = tokens;
  const realNow = Date.now;
  Date.now = () => realNow() + 10 * 86400000;
  await check(new Request(callbackUrl));
  Date.now = realNow;
  assert.equal(tokens, before + 1, 'expired token is fetched again');
  console.log('PASS QPay invoice, callback, underpayment, wrong invoice and token expiry');
} finally {
  await rm(dir, { recursive: true, force: true });
}
