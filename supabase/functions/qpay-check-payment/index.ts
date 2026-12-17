import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

// Салбар бүр өөр өөрийн QPay мерчанттай байж болно: CUPPA одоогийн (угтваргүй)
// хувьсагчаа, UP/Яармаг харин _UP/_YARMAG угтвартай хувьсагчаа ашиглана.
// Тухайн салбарын мэдээлэл тохируулаагүй бол зөвхөн тэр салбарт нь DEMO горим
// хэвээр ажиллана — бусад салбарт бодит мерчант тохируулсан эсэхээс үл хамаарна.
type Branch = "cuppa" | "up" | "yarmag";
const BRANCH_SUFFIX: Record<Branch, string> = { cuppa: "", up: "_UP", yarmag: "_YARMAG" };
function normalizeBranch(value: unknown): Branch {
  return value === "up" || value === "yarmag" ? value : "cuppa";
}
function qpayConfigFor(branch: Branch) {
  const suf = BRANCH_SUFFIX[branch];
  const branchClientId = Deno.env.get(`QPAY_CLIENT_ID${suf}`) || "";
  const branchClientSecret = Deno.env.get(`QPAY_CLIENT_SECRET${suf}`) || "";
  const branchBaseUrl = Deno.env.get(`QPAY_BASE_URL${suf}`) || "";
  const demoMode = !branchClientId || !branchClientSecret;
  const configError = !demoMode && !branchBaseUrl
    ? `${branch.toUpperCase()} салбар: QPAY_CLIENT_ID${suf}/SECRET${suf} тохируулсан ч QPAY_BASE_URL${suf} тохируулаагүй байна. Sandbox руу чимээгүй унахаас сэргийлж энд зогсоов — жинхэнэ мерчант хаягаа тодорхой тохируулна уу.`
    : "";
  // qpay-create-invoice хараахан салбар тус бүрийн мерчант рүү шилжээгүй үед (CUPPA-гийн
  // дансаар л бүх захиалгыг нэхэмжилдэг) ирсэн invoiceId нь DEMO- биш жинхэнэ байж болно —
  // ийм үед энэ салбарын өөрийн creds байхгүй ч CUPPA-гийнхаар шалгана, эс бөгөөс аль хэдийн
  // төлөгдсөн захиалга мөнхөд "эрх баталгаажсангүй" болно. demoMode нь DEMO- нэхэмжлэлийн
  // автомат төлөлтийг зөвхөн тухайн салбарын өөрийн creds байгаа эсэхээр л шийднэ.
  const clientId = branchClientId || Deno.env.get("QPAY_CLIENT_ID") || "";
  const clientSecret = branchClientSecret || Deno.env.get("QPAY_CLIENT_SECRET") || "";
  const baseUrlRaw = branchBaseUrl || Deno.env.get("QPAY_BASE_URL") || "";
  return { branch, baseUrl: baseUrlRaw || "https://merchant-sandbox.qpay.mn", clientId, clientSecret, demoMode, configError };
}
type QpayConfig = ReturnType<typeof qpayConfigFor>;
const DEMO_AUTO_PAY_MS = 15000;
const TRAINING_FEE = 50000; // qpay-create-invoice доторх утгатай ижил байх ёстой

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const tokenCache = new Map<string, { token: string; expiresAt: number }>();

async function getQpayToken(config: QpayConfig): Promise<string> {
  const cached = tokenCache.get(config.clientId);
  if (cached && cached.expiresAt > Date.now()) return cached.token;
  const basic = btoa(`${config.clientId}:${config.clientSecret}`);
  const res = await fetch(`${config.baseUrl}/v2/auth/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}` },
  });
  if (!res.ok) throw new Error(`QPay auth амжилтгүй (${res.status}): ${await res.text()}`);
  const json = await res.json();
  // QPay sends expires_in as a Unix timestamp (seconds), not as a lifetime.
  const expiresIn = Number(json.expires_in) || 3600;
  const expiresAt = expiresIn > 1e9 ? expiresIn * 1000 : Date.now() + expiresIn * 1000;
  tokenCache.set(config.clientId, { token: json.access_token, expiresAt: expiresAt - 60000 });
  return json.access_token;
}

async function markPaid(admin: ReturnType<typeof createClient>, isTraining: boolean, orderNumber: string, registrationId: number) {
  const { error } = isTraining
    ? await admin.from("training_registrations").update({ payment_status: "paid" }).eq("id", registrationId)
    : await admin.from("orders").update({ payment_status: "paid" }).eq("order_number", orderNumber);
  if (error) throw new Error(error.message);
}

// И-баримт үүсгэх нь төлбөр баталгаажуулалтын зэрэгцээ, туслах алхам тул энд гарсан
// ямар ч алдаа (жишээ нь QPay дээр eBarimt тохиргоо идэвхжээгүй байх) захиалгыг
// "төлөгдсөн" гэдгээс нь саатуулахгүй — зөвхөн ebarimt_data-д алдааг хадгална.
async function createEbarimt(
  admin: ReturnType<typeof createClient>,
  config: QpayConfig,
  orderNumber: string,
  paymentId: string | undefined,
  receiptType: string | null,
  registerNumber: string | null,
  token: string,
) {
  try {
    if (!paymentId) throw new Error("payment_id ирсэнгүй.");
    const res = await fetch(`${config.baseUrl}/v2/ebarimt_v3/create`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        payment_id: paymentId,
        ebarimt_receiver_type: receiptType === "company" ? "84" : "83",
        ebarimt_receiver: receiptType === "company" ? (registerNumber || "") : "",
      }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(`QPay ebarimt_v3/create амжилтгүй (${res.status}): ${JSON.stringify(body)}`);
    await admin.from("orders").update({ ebarimt_data: body }).eq("order_number", orderNumber);
  } catch (e) {
    await admin.from("orders").update({ ebarimt_data: { error: String((e as Error)?.message || e) } }).eq("order_number", orderNumber);
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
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
      : await admin.from("orders").select("qpay_invoice_id, subtotal, delivery_fee, receipt_type, register_number, ebarimt_data, branch").eq("order_number", orderNumber).single();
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
    // Сургалт үргэлж CUPPA-гийн мерчантаар л явна, салбараар шүүгдэхгүй.
    const config = qpayConfigFor(isTraining ? "cuppa" : normalizeBranch(record.branch));
    if (config.configError) {
      return new Response(JSON.stringify({ error: config.configError }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (String(invoiceId).startsWith("DEMO-")) {
      const createdAt = Number(String(invoiceId).split("-")[1] || 0);
      const paid = config.demoMode && createdAt > 0 && Date.now() - createdAt >= DEMO_AUTO_PAY_MS;
      if (paid) await markPaid(admin, isTraining, orderNumber, registrationId);
      return reply({ paid, paidAmount: paid ? undefined : 0, demo: true });
    }

    const token = await getQpayToken(config);
    const checkRes = await fetch(`${config.baseUrl}/v2/payment/check`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ object_type: "INVOICE", object_id: invoiceId, offset: { page_number: 1, page_limit: 100 } }),
    });
    if (!checkRes.ok) throw new Error(`QPay payment/check амжилтгүй (${checkRes.status}): ${await checkRes.text()}`);
    const check = await checkRes.json();
    const rows: { payment_status?: string; payment_id?: string }[] = check.rows || [];
    const paidRow = rows.find((r) => r.payment_status === "PAID");
    // Төлсөн дүн захиалгын дүнгээс бага бол төлөгдсөнд тооцохгүй.
    const paid = Number(check.paid_amount || 0) >= expectedAmount && !!paidRow;
    if (paid) {
      await markPaid(admin, isTraining, orderNumber, registrationId);
      // И-баримтыг нэг л удаа үүсгэнэ — дахин polling хийх бүрт давтахгүй.
      if (!isTraining && !record.ebarimt_data) {
        await createEbarimt(admin, config, orderNumber, paidRow?.payment_id, record.receipt_type, record.register_number, token);
      }
    }

    return reply({ paid, paidAmount: check.paid_amount || 0, demo: false });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e?.message || e) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
