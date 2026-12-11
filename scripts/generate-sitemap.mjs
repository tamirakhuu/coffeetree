// Generates public/sitemap.xml from live Supabase data before each build.
import { createClient } from "@supabase/supabase-js";
import { writeFileSync } from "node:fs";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../src/supabaseClient.js";
import { slugify } from "../src/routing.js";
import { hiddenMenuBrands, brandMenuKey } from "../src/utils/brandMenu.js";

const SITE = "https://cuppa.mn";
const STATIC_PATHS = ["/", "/bestseller", "/new", "/discount", "/about", "/training"];

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const [{ data: categories }, { data: brands }, { data: products }] = await Promise.all([
  supabase.from("categories").select("id"),
  supabase.from("brands").select("id,name"),
  supabase.from("products").select("id,created_at"),
]);

const urls = [
  ...STATIC_PATHS.map((loc) => ({ loc: `${SITE}${loc}` })),
  ...(categories || []).map((c) => ({ loc: `${SITE}/category/${c.id}` })),
  ...(brands || []).filter((b) => !hiddenMenuBrands.has(brandMenuKey(b.name))).map((b) => ({ loc: `${SITE}/brand/${slugify(b.name)}` })),
  ...(products || []).map((p) => ({ loc: `${SITE}/product/${p.id}`, lastmod: p.created_at?.slice(0, 10) })),
];

const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
  .map((u) => `  <url><loc>${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}</url>`)
  .join("\n")}\n</urlset>\n`;

writeFileSync(new URL("../public/sitemap.xml", import.meta.url), xml);
console.log(`sitemap.xml: ${urls.length} URL бичив.`);
