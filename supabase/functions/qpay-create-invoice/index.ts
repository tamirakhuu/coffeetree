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
  const clientId = Deno.env.get(`QPAY_CLIENT_ID${suf}`) || "";
  const clientSecret = Deno.env.get(`QPAY_CLIENT_SECRET${suf}`) || "";
  const invoiceCode = Deno.env.get(`QPAY_INVOICE_CODE${suf}`) || "";
  const baseUrlRaw = Deno.env.get(`QPAY_BASE_URL${suf}`) || "";
  const demoMode = !clientId || !clientSecret || !invoiceCode;
  const configError = !demoMode && !baseUrlRaw
    ? `${branch.toUpperCase()} салбар: QPAY_CLIENT_ID${suf}/SECRET${suf}/INVOICE_CODE${suf} тохируулсан ч QPAY_BASE_URL${suf} тохируулаагүй байна. Sandbox руу чимээгүй унахаас сэргийлж энд зогсоов — жинхэнэ мерчант хаягаа тодорхой тохируулна уу.`
    : "";
  return { branch, baseUrl: baseUrlRaw || "https://merchant-sandbox.qpay.mn", clientId, clientSecret, invoiceCode, demoMode, configError };
}
type QpayConfig = ReturnType<typeof qpayConfigFor>;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const DEMO_QR_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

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

const TRAINING_FEE = 50000;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const { orderNumber, registrationId, phone, description, kind } = await req.json();
    const isTraining = kind === "training";

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    let amount: number;
    let senderInvoiceNo: string;
    let orderBranch: Branch = "cuppa"; // сургалт үргэлж CUPPA-гийн мерчантаар л явна, салбараар шүүгдэхгүй

    // АЮУЛГҮЙ БАЙДАЛ: orderNumber/registrationId-г хөтчөөс итгэж авахгүй — тухайн
    // захиалга/бүртгэлийн утасны дугаартай таарч байгаа эсэхийг шалгана. Эс бөгөөс
    // захиалгын дугаарыг (зөвхөн 6 оронтой тоо) таасан хэн ч бусдын invoice-ийг
    // дахин үүсгэж, жинхэнэ үйлчлүүлэгчийн төлбөр баталгаажуулалтыг эвдэж болно.
    if (!phone) {
      return new Response(JSON.stringify({ error: "phone заавал шаардлагатай." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (isTraining) {
      if (!registrationId) {
        return new Response(JSON.stringify({ error: "registrationId заавал шаардлагатай." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const { data: reg, error: regErr } = await admin
        .from("training_registrations")
        .select("id, phone")
        .eq("id", registrationId)
        .single();
      if (regErr || !reg || reg.phone !== String(phone).trim()) {
        return new Response(JSON.stringify({ error: "Бүртгэл олдсонгүй." }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      amount = TRAINING_FEE;
      senderInvoiceNo = `training-${registrationId}`;
    } else {
      if (!orderNumber) {
        return new Response(JSON.stringify({ error: "orderNumber заавал шаардлагатай." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const { data: order, error: orderErr } = await admin
        .from("orders")
        .select("subtotal, delivery_fee, phone, branch")
        .eq("order_number", orderNumber)
        .single();
      if (orderErr || !order || order.phone !== String(phone).trim()) {
        return new Response(JSON.stringify({ error: "Захиалга олдсонгүй." }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      amount = Number(order.subtotal || 0) + Number(order.delivery_fee || 0);
      senderInvoiceNo = orderNumber;
      orderBranch = normalizeBranch(order.branch);
    }

    const config = qpayConfigFor(orderBranch);
    if (config.configError) {
      return new Response(JSON.stringify({ error: config.configError }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let result: { invoiceId: string; qrText: string; qrImage: string; urls: unknown[]; demo: boolean; amount: number };

    if (config.demoMode) {
      result = {
        invoiceId: `DEMO-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        qrText: `DEMO-QPAY-${senderInvoiceNo}`,
        qrImage: DEMO_QR_PNG_BASE64,
        urls: [],
        demo: true,
        amount,
      };
    } else {
      const token = await getQpayToken(config);
      const invRes = await fetch(`${config.baseUrl}/v2/invoice`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          invoice_code: config.invoiceCode,
          sender_invoice_no: senderInvoiceNo,
          invoice_receiver_code: "terminal",
          invoice_description: description || (isTraining ? `CUPPA сургалт ${senderInvoiceNo}` : `CUPPA захиалга ${senderInvoiceNo}`),
          amount,
          callback_url: `${SUPABASE_URL}/functions/v1/qpay-check-payment?kind=${isTraining ? "training" : "order"}&ref=${encodeURIComponent(isTraining ? registrationId : orderNumber)}`,
        }),
      });
      if (!invRes.ok) throw new Error(`QPay invoice амжилтгүй (${invRes.status}): ${await invRes.text()}`);
      const inv = await invRes.json();
      result = {
        invoiceId: inv.invoice_id,
        qrText: inv.qr_text,
        qrImage: inv.qr_image,
        urls: inv.urls || [],
        demo: false,
        amount,
      };
    }

    if (isTraining) {
      await admin.from("training_registrations").update({ qpay_invoice_id: result.invoiceId }).eq("id", registrationId);
    } else {
      await admin.from("orders").update({ qpay_invoice_id: result.invoiceId }).eq("order_number", orderNumber);
    }

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e?.message || e) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
