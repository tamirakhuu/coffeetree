import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const QPAY_BASE_URL = Deno.env.get("QPAY_BASE_URL") || "https://merchant-sandbox.qpay.mn";
const QPAY_CLIENT_ID = Deno.env.get("QPAY_CLIENT_ID") || "";
const QPAY_CLIENT_SECRET = Deno.env.get("QPAY_CLIENT_SECRET") || "";
const DEMO_MODE = !QPAY_CLIENT_ID || !QPAY_CLIENT_SECRET;
const CONFIG_ERROR = !DEMO_MODE && !Deno.env.get("QPAY_BASE_URL")
  ? "QPAY_CLIENT_ID/SECRET тохируулсан ч QPAY_BASE_URL тохируулаагүй байна. Sandbox руу чимээгүй унахаас сэргийлж энд зогсоов — жинхэнэ мерчант хаягаа (QPAY_BASE_URL) тодорхой тохируулна уу."
  : "";
const DEMO_AUTO_PAY_MS = 15000;
const TRAINING_FEE = 50000; // qpay-create-invoice доторх утгатай ижил байх ёстой

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

let cachedToken: { token: string; expiresAt: number } | null = null;

async function getQpayToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.token;
  const basic = btoa(`${QPAY_CLIENT_ID}:${QPAY_CLIENT_SECRET}`);
  const res = await fetch(`${QPAY_BASE_URL}/v2/auth/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}` },
  });
  if (!res.ok) throw new Error(`QPay auth амжилтгүй (${res.status}): ${await res.text()}`);
  const json = await res.json();
  // QPay sends expires_in as a Unix timestamp (seconds), not as a lifetime.
  const expiresIn = Number(json.expires_in) || 3600;
  const expiresAt = expiresIn > 1e9 ? expiresIn * 1000 : Date.now() + expiresIn * 1000;
  cachedToken = { token: json.access_token, expiresAt: expiresAt - 60000 };
  return cachedToken.token;
}

async function markPaid(admin: ReturnType<typeof createClient>, isTraining: boolean, orderNumber: string, registrationId: number) {
  const { error } = isTraining
    ? await admin.from("training_registrations").update({ payment_status: "paid" }).eq("id", registrationId)
    : await admin.from("orders").update({ payment_status: "paid" }).eq("order_number", orderNumber);
  if (error) throw new Error(error.message);
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (CONFIG_ERROR) {
    return new Response(JSON.stringify({ error: CONFIG_ERROR }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  try {
    // QPay's callback carries ?kind&ref (see qpay-create-invoice); the browser sends a JSON body.
    // A callback is only a hint: the invoice id comes from our database and QPay is asked again.
    const query = new URL(req.url).searchParams;
    const ref = query.get("ref");
    const input = ref
      ? { kind: query.get("kind"), orderNumber: ref, registrationId: Number(ref), invoiceId: "" }
      : await req.json();
    const { orderNumber, registrationId, kind } = input;
    let invoiceId = input.invoiceId;
    const isTraining = kind === "training";
    const reply = (body: unknown) => new Response(ref ? "SUCCESS" : JSON.stringify(body), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": ref ? "text/plain" : "application/json" },
    });
    if ((!ref && !invoiceId) || (isTraining ? !registrationId : !orderNumber)) {
      return new Response(JSON.stringify({ error: "invoiceId болон orderNumber/registrationId заавал шаардлагатай." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    // АЮУЛГҮЙ БАЙДАЛ: Хөтчөөс ирсэн invoiceId-д итгэхгүй. Тухайн захиалга/бүртгэлд
    // өгөгдлийн санд хадгалагдсан invoice-ийг л шалгана. Эс бөгөөс өөр (хямд)
    // төлөгдсөн invoice-ийн дугаараар үнэтэй захиалгыг "төлөгдсөн" болгож болно.
    const { data: record, error: recErr } = isTraining
      ? await admin.from("training_registrations").select("qpay_invoice_id").eq("id", registrationId).single()
      : await admin.from("orders").select("qpay_invoice_id, subtotal, delivery_fee").eq("order_number", orderNumber).single();
    if (recErr || !record || !record.qpay_invoice_id || (!ref && record.qpay_invoice_id !== String(invoiceId))) {
      return new Response(JSON.stringify({ error: "Нэхэмжлэл энэ захиалгад хамаарахгүй байна." }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    invoiceId = record.qpay_invoice_id;
    const expectedAmount = isTraining
      ? TRAINING_FEE
      : Number(record.subtotal || 0) + Number(record.delivery_fee || 0);

    if (String(invoiceId).startsWith("DEMO-")) {
      const createdAt = Number(String(invoiceId).split("-")[1] || 0);
      const paid = DEMO_MODE && createdAt > 0 && Date.now() - createdAt >= DEMO_AUTO_PAY_MS;
      if (paid) await markPaid(admin, isTraining, orderNumber, registrationId);
      return reply({ paid, paidAmount: paid ? undefined : 0, demo: true });
    }

    const token = await getQpayToken();
    const checkRes = await fetch(`${QPAY_BASE_URL}/v2/payment/check`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ object_type: "INVOICE", object_id: invoiceId, offset: { page_number: 1, page_limit: 100 } }),
    });
    if (!checkRes.ok) throw new Error(`QPay payment/check амжилтгүй (${checkRes.status}): ${await checkRes.text()}`);
    const check = await checkRes.json();
    const rows = check.rows || [];
    // Төлсөн дүн захиалгын дүнгээс бага бол төлөгдсөнд тооцохгүй.
    const paid = Number(check.paid_amount || 0) >= expectedAmount &&
      rows.some((r: { payment_status?: string }) => r.payment_status === "PAID");
    if (paid) await markPaid(admin, isTraining, orderNumber, registrationId);

    return reply({ paid, paidAmount: check.paid_amount || 0, demo: false });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e?.message || e) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
