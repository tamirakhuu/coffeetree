import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { timingSafeEqual } from "node:crypto";

// Гадны POS/кассын систем манай anon/service түлхүүргүйгээр дуудна тул энэ функц
// өөрийн тусгай STOCK_SYNC_API_KEY-ээр нэвтрэлтээ шалгана (config.toml-д verify_jwt=false).
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const STOCK_SYNC_API_KEY = Deno.env.get("STOCK_SYNC_API_KEY") || "";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

// Энгийн === харьцуулалт нь timing attack-д өртдөг (хариу буцах хурдаар key-г таамаглаж болно) тул
// тогтмол хугацаанд харьцуулна.
function safeEqual(a: string, b: string): boolean {
  const bufA = new TextEncoder().encode(a);
  const bufB = new TextEncoder().encode(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

type StockUpdate = { sku?: unknown; unitStock?: unknown; boxStock?: unknown };

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    if (!STOCK_SYNC_API_KEY) return json({ error: "STOCK_SYNC_API_KEY тохируулаагүй байна." }, 500);
    if (!safeEqual(req.headers.get("Authorization") || "", `Bearer ${STOCK_SYNC_API_KEY}`)) {
      return json({ error: "Эрх хүрэлцэхгүй байна." }, 401);
    }

    const body = await req.json().catch(() => null);
    const updates: StockUpdate[] = Array.isArray(body?.updates) ? body.updates : [];
    if (!updates.length) return json({ error: "updates массив (sku, unitStock/boxStock) заавал шаардлагатай." }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
    const results = [];
    for (const u of updates) {
      const sku = String(u?.sku ?? "").trim();
      if (!sku) { results.push({ sku: u?.sku ?? null, status: "invalid" }); continue; }
      // Зөвхөн нөөцийн тоог л бичдэг — энэ endpoint-оор бараа үүсгэх, нэр/үнэ өөрчлөх боломжгүй.
      const patch: Record<string, number> = {};
      if (u.unitStock !== undefined && u.unitStock !== null && Number.isFinite(Number(u.unitStock))) patch.web_unit_stock = Number(u.unitStock);
      if (u.boxStock !== undefined && u.boxStock !== null && Number.isFinite(Number(u.boxStock))) patch.web_box_stock = Number(u.boxStock);
      if (!Object.keys(patch).length) { results.push({ sku, status: "invalid" }); continue; }
      const { data, error } = await admin.from("products").update(patch).eq("pos_sku", sku).select("id");
      if (error) { results.push({ sku, status: "error", message: error.message }); continue; }
      results.push({ sku, status: data?.length ? "ok" : "not_found" });
    }
    return json({ results });
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
