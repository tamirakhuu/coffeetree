const KEY = /^(products|categories|category-tiles)\/[^/]+$/;
const MAX_BYTES = 5 * 1024 * 1024;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, PUT",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

const reply = (status, body) => new Response(body, { status, headers: CORS });

function serve(object, method) {
  const headers = new Headers(CORS);
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  headers.set("X-Content-Type-Options", "nosniff");
  // an uploaded SVG must not run scripts when opened directly
  headers.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  if (!("body" in object)) return new Response(null, { status: 304, headers });
  return new Response(method === "HEAD" ? null : object.body, { headers });
}

async function isAdmin(authorization, env) {
  if (!authorization) return false;
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/is_admin`, {
    method: "POST",
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: authorization, "Content-Type": "application/json" },
    body: "{}",
  });
  return res.ok && (await res.json()) === true;
}

export default {
  async fetch(request, env) {
    const { method } = request;
    if (method === "OPTIONS") return reply(204, null);
    let key = "";
    try {
      key = decodeURIComponent(new URL(request.url).pathname.slice(1));
    } catch {}
    if (!KEY.test(key)) return reply(404, "Not found");

    if (method === "GET" || method === "HEAD") {
      let object = await env.IMAGES.get(key, { onlyIf: request.headers });
      if (!object) {
        // not copied yet: pull it from Supabase Storage once and keep it
        const source = await fetch(`${env.SUPABASE_URL}/storage/v1/object/public/product-images/${key.split("/").map(encodeURIComponent).join("/")}`);
        if (!source.ok) return reply(404, "Not found");
        await env.IMAGES.put(key, await source.arrayBuffer(), {
          httpMetadata: { contentType: source.headers.get("Content-Type") },
        });
        object = await env.IMAGES.get(key);
      }
      return serve(object, method);
    }

    if (method === "PUT") {
      if (!(await isAdmin(request.headers.get("Authorization"), env))) return reply(403, "Forbidden");
      const type = request.headers.get("Content-Type") || "";
      if (!type.startsWith("image/")) return reply(415, "Images only");
      const body = await request.arrayBuffer();
      if (body.byteLength > MAX_BYTES) return reply(413, "Too large");
      const saved = await env.IMAGES.put(key, body, {
        httpMetadata: { contentType: type },
        onlyIf: new Headers({ "If-None-Match": "*" }), // never overwrite: URLs are cached for a year
      });
      return saved ? reply(201, "Created") : reply(409, "Already exists");
    }

    return reply(405, "Method not allowed");
  },
};
