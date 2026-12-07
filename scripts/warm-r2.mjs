// Copies every image the database references into R2 by requesting it once through the Worker.
// Usage: node scripts/warm-r2.mjs   (safe to re-run)
import { readFileSync } from "node:fs";

const SUPABASE_URL = "https://vbgqgwfcklkfecvocsyt.supabase.co";
const WORKER_URL = "https://cuppa-images.cuppa-store.workers.dev";
const key = readFileSync(new URL("../src/supabaseClient.js", import.meta.url), "utf8").match(/eyJ[\w.-]+/)[0];

// the network here resets connections now and then
async function get(url, init, tries = 6) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, init);
      const body = await res.arrayBuffer();
      if (res.status < 500 || i === tries) return { res, body };
    } catch (e) {
      if (i === tries) throw e;
    }
    await new Promise((r) => setTimeout(r, i * 1000));
  }
}

const paths = new Set();
const pattern = /(?:\/storage\/v1\/object\/public\/product-images|cuppa-images\.cuppa-store\.workers\.dev)\/([\w\/.%-]+)/g;
for (const table of ["products", "categories", "subcategories", "brands"]) {
  for (let offset = 0; ; offset += 1000) {
    const { res, body } = await get(`${SUPABASE_URL}/rest/v1/${table}?select=*&limit=1000&offset=${offset}`, { headers: { apikey: key } });
    if (!res.ok) throw new Error(`${table}: ${res.status}`);
    const text = Buffer.from(body).toString();
    for (const m of text.matchAll(pattern)) paths.add(m[1]);
    if (JSON.parse(text).length < 1000) break;
  }
}

console.log(`${paths.size} images referenced`);
const failed = [];
const queue = [...paths];
let bytes = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let path; (path = queue.pop()); ) {
    try {
      const { res, body } = await get(`${WORKER_URL}/${path}`);
      if (res.ok) bytes += body.byteLength;
      else failed.push(`${res.status} ${path}`);
    } catch (e) {
      failed.push(`${e.cause?.code || e.message} ${path}`);
    }
  }
}));

console.log(`ok ${paths.size - failed.length}, failed ${failed.length}, ${(bytes / 1048576).toFixed(1)} MB`);
if (failed.length) {
  console.log(failed.join("\n"));
  process.exitCode = 1;
}
