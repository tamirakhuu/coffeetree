// Runs both QPay edge functions in Node with a fake database and a fake QPay.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const env = {
  SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'key', QPAY_BASE_URL: 'https://qpay.test',
  QPAY_CLIENT_ID: 'id', QPAY_CLIENT_SECRET: 'secret', QPAY_INVOICE_CODE: 'CODE',
  // UP has its own real merchant configured; Яармаг has none at all, so it must stay demo-only
  // even though CUPPA and UP both have real credentials in the same environment.
  QPAY_CLIENT_ID_UP: 'id-up', QPAY_CLIENT_SECRET_UP: 'secret-up', QPAY_INVOICE_CODE_UP: 'CODE-UP', QPAY_BASE_URL_UP: 'https://qpay.test',
};
globalThis.Deno = { env: { get: (k) => env[k] } };
const orders = {
  'C-1': { order_number: 'C-1', phone: '99112233', subtotal: 40000, delivery_fee: 0, payment_status: 'unpaid', branch: 'cuppa', receipt_type: 'individual' },
  'U-1': { order_number: 'U-1', phone: '99112233', subtotal: 20000, delivery_fee: 0, payment_status: 'unpaid', branch: 'up', receipt_type: 'company', register_number: '12345678' },
  'Y-1': { order_number: 'Y-1', phone: '99112233', subtotal: 10000, delivery_fee: 0, payment_status: 'unpaid', branch: 'yarmag' },
};
globalThis.createClient = () => ({
  from: () => ({
    select: () => ({ eq: (_, v) => ({ single: async () => ({ data: orders[v] || null }) }) }),
    update: (patch) => ({ eq: async (_, v) => { Object.assign(orders[v], patch); return {}; } }),
  }),
});
let paidAmount = 0, tokenFetches = 0, callbackUrl, lastInvoiceCode, lastAuthHeader, lastCheckAuthHeader, lastEbarimtBody;
globalThis.fetch = async (url, init) => {
  if (url.endsWith('/v2/auth/token')) {
    tokenFetches++;
    lastAuthHeader = init.headers.Authorization;
    return Response.json({ access_token: 't' + tokenFetches, expires_in: Math.floor(Date.now() / 1000) + 86400 });
  }
  if (url.endsWith('/v2/invoice')) {
    const body = JSON.parse(init.body);
    callbackUrl = body.callback_url;
    lastInvoiceCode = body.invoice_code;
    return Response.json({ invoice_id: 'INV-' + body.sender_invoice_no, qr_text: 'q', qr_image: 'i', urls: [] });
  }
  if (url.endsWith('/v2/payment/check')) {
    lastCheckAuthHeader = init.headers.Authorization;
    return Response.json({ paid_amount: paidAmount, rows: paidAmount ? [{ payment_status: 'PAID', payment_id: 'P1' }] : [] });
  }
  if (url.endsWith('/v2/ebarimt_v3/create')) {
    lastEbarimtBody = JSON.parse(init.body);
    return Response.json({ id: 'EB-1' });
  }
  return Response.json({});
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

  // CUPPA (default, unsuffixed env vars) — unchanged behavior.
  let res = await create(post({ orderNumber: 'C-1', phone: '99112233' }));
  assert.equal(res.status, 200);
  const cuppaResult = await res.json();
  assert.equal(cuppaResult.demo, false);
  assert.equal(orders['C-1'].qpay_invoice_id, 'INV-C-1');
  assert.equal(lastInvoiceCode, 'CODE');
  assert.equal(lastAuthHeader, `Basic ${btoa('id:secret')}`);
  assert.equal(callbackUrl, 'https://db.test/functions/v1/qpay-check-payment?kind=order&ref=C-1');
  console.log('PASS CUPPA order invoice uses the default (unsuffixed) QPay merchant');

  // UP — its own real merchant, via QPAY_*_UP env vars.
  res = await create(post({ orderNumber: 'U-1', phone: '99112233' }));
  assert.equal(res.status, 200);
  const upResult = await res.json();
  assert.equal(upResult.demo, false);
  assert.equal(orders['U-1'].qpay_invoice_id, 'INV-U-1');
  assert.equal(lastInvoiceCode, 'CODE-UP', 'UP order must invoice through its own invoice_code, not CUPPA\'s');
  assert.equal(lastAuthHeader, `Basic ${btoa('id-up:secret-up')}`, 'UP order must authenticate with its own client_id/secret');
  console.log('PASS UP order invoice uses the QPAY_*_UP merchant, separate from CUPPA');

  // Яармаг — no _YARMAG env vars configured at all, so it must fall back to demo mode
  // for this branch only, even though CUPPA and UP both have real credentials.
  res = await create(post({ orderNumber: 'Y-1', phone: '99112233' }));
  assert.equal(res.status, 200);
  const yarmagResult = await res.json();
  assert.equal(yarmagResult.demo, true, 'Яармаг has no real merchant configured, so it must demo-fall-back on its own');
  assert.match(orders['Y-1'].qpay_invoice_id, /^DEMO-/);
  console.log('PASS Яармаг order with no QPAY_*_YARMAG configured stays demo-only, independent of CUPPA/UP');

  // check-payment must also resolve the merchant per the order's own branch. It runs as a
  // separate function/module from qpay-create-invoice (its own token cache), so this forces
  // a fresh auth/token call — which must use UP's own credentials, not CUPPA's.
  paidAmount = 20000;
  const upCallback = `https://db.test/functions/v1/qpay-check-payment?kind=order&ref=U-1`;
  await check(new Request(upCallback));
  assert.equal(orders['U-1'].payment_status, 'paid');
  assert.equal(lastAuthHeader, `Basic ${btoa('id-up:secret-up')}`, 'checking a UP order must authenticate with UP\'s own credentials');
  assert.equal(lastCheckAuthHeader, `Bearer t${tokenFetches}`, 'the payment/check call must use the token just fetched for UP');
  assert.equal(lastEbarimtBody.ebarimt_receiver_type, '84', 'QPay expects "84" for a company receiver, not "COMPANY"');
  assert.equal(lastEbarimtBody.ebarimt_receiver, '12345678', 'company receipts must carry the register number');
  console.log('PASS checking a UP order authenticates against its own QPay merchant, not CUPPA\'s');

  // Яармаг's DEMO invoice still auto-pays after the demo window, scoped to that branch alone.
  const yarmagCallback = `https://db.test/functions/v1/qpay-check-payment?kind=order&ref=Y-1`;
  const realNow = Date.now;
  Date.now = () => realNow() + 20000;
  await check(new Request(yarmagCallback));
  Date.now = realNow;
  assert.equal(orders['Y-1'].payment_status, 'paid', 'Яармаг demo invoice auto-pays after the demo window');
  console.log('PASS Яармаг demo invoice still auto-pays after its own demo window');

  // Original CUPPA-only regression coverage: underpayment, wrong invoice, token expiry.
  paidAmount = 39999;
  const cuppaCallback = `https://db.test/functions/v1/qpay-check-payment?kind=order&ref=C-1`;
  await check(new Request(cuppaCallback));
  assert.equal(orders['C-1'].payment_status, 'unpaid', 'underpayment must not count');

  assert.equal((await check(post({ invoiceId: 'OTHER', orderNumber: 'C-1' }))).status, 403);

  paidAmount = 40000;
  const okRes = await check(new Request(cuppaCallback));
  assert.equal(await okRes.text(), 'SUCCESS');
  assert.equal(orders['C-1'].payment_status, 'paid');
  assert.equal(lastEbarimtBody.ebarimt_receiver_type, '83', 'QPay expects "83" for an individual receiver, not "CITIZEN"');
  assert.equal(lastEbarimtBody.ebarimt_receiver, '', 'an individual receipt carries no register number');

  const beforeTokens = tokenFetches;
  const realNow2 = Date.now;
  Date.now = () => realNow2() + 10 * 86400000;
  await check(new Request(cuppaCallback));
  Date.now = realNow2;
  assert.equal(tokenFetches, beforeTokens + 1, 'expired token is fetched again');
  console.log('PASS QPay invoice, callback, underpayment, wrong invoice and token expiry');

  // qpay-create-invoice is still running old, branch-unaware code in production, so it
  // invoices every branch through CUPPA's own merchant. qpay-check-payment must fall back
  // to CUPPA's credentials for a branch with no merchant of its own, or an already-paid
  // order like this would be stuck "unverifiable" forever.
  orders['Y-2'] = { order_number: 'Y-2', phone: '99112233', subtotal: 5000, delivery_fee: 0, payment_status: 'unpaid', branch: 'yarmag', qpay_invoice_id: 'INV-LEGACY-1' };
  paidAmount = 5000;
  await check(post({ invoiceId: 'INV-LEGACY-1', orderNumber: 'Y-2' }));
  assert.equal(orders['Y-2'].payment_status, 'paid', 'a real (non-DEMO) invoice for a branch with no merchant of its own must still be checkable');
  assert.equal(lastAuthHeader, `Basic ${btoa('id:secret')}`, 'a branch with no merchant of its own must fall back to CUPPA\'s credentials, not empty ones');
  console.log('PASS a branch with no merchant of its own falls back to CUPPA\'s credentials for an already-real invoice');
} finally {
  await rm(dir, { recursive: true, force: true });
}
