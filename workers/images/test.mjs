// node workers/images/test.mjs
import assert from "node:assert/strict";
import worker from "./index.js";

const store = new Map();
const wrap = (v) => ({ body: v.body, httpEtag: '"x"', writeHttpMetadata: (h) => h.set("Content-Type", v.type) });
const env = {
  SUPABASE_URL: "https://sb.test",
  SUPABASE_ANON_KEY: "anon",
  IMAGES: {
    get: async (k) => (store.has(k) ? wrap(store.get(k)) : null),
    put: async (k, body, o) => {
      if (o.onlyIf && store.has(k)) return null;
      store.set(k, { body, type: o.httpMetadata.contentType });
      return {};
    },
  },
};
let sourceHits = 0;
let lastSource = "";
globalThis.fetch = async (url, init) => {
  if (url.endsWith("/rpc/is_admin")) return Response.json(init.headers.Authorization === "Bearer admin");
  sourceHits++;
  lastSource = url;
  return url.endsWith("/products/old.webp")
    ? new Response("img", { headers: { "Content-Type": "image/webp" } })
    : new Response("", { status: 400 });
};
const call = (method, path, headers = {}) =>
  worker.fetch(new Request(`https://w.test/${path}`, { method, headers, body: method === "PUT" ? "data" : undefined }), env);
const up = (token) => ({ Authorization: `Bearer ${token}`, "Content-Type": "image/webp" });

assert.equal((await call("GET", "products/old.webp")).status, 200);
assert.equal(await (await call("GET", "products/old.webp")).text(), "img");
assert.equal(sourceHits, 1, "second read comes from R2");
assert.equal((await call("GET", "products/missing.webp")).status, 404);
assert.equal((await call("GET", "secret/x.webp")).status, 404);
assert.equal((await call("GET", "products%2Fa%2Fb")).status, 404);
assert.equal((await call("GET", "products/%E0%A4%A")).status, 404);
await call("GET", "products/a%20b.v60%20dripper");
assert.ok(lastSource.endsWith("/products/a%20b.v60%20dripper"), "odd names reach Supabase intact");
assert.equal((await call("PUT", "products/new.webp")).status, 403);
assert.equal((await call("PUT", "products/new.webp", up("user"))).status, 403);
assert.equal((await call("PUT", "products/new.webp", { ...up("admin"), "Content-Type": "text/html" })).status, 415);
assert.equal((await call("PUT", "products/new.webp", up("admin"))).status, 201);
assert.equal((await call("PUT", "products/new.webp", up("admin"))).status, 409);
assert.equal((await call("DELETE", "products/new.webp")).status, 405);
console.log("ok");
