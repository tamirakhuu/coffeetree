// One-off cleanup: shrink existing PNGs in Supabase Storage to WebP.
// Usage: node scripts/optimize-images.mjs --dry-run
//        node scripts/optimize-images.mjs
//        node scripts/optimize-images.mjs --all   (process every PNG, not just >300KB ones)
//
// Requires SUPABASE_URL and SERVICE_ROLE_KEY in the environment or a .env file
// (never commit the service role key).
try { process.loadEnvFile(); } catch {}

import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error("SUPABASE_URL болон SERVICE_ROLE_KEY environment variable-аар заавал өгнө үү.");
  process.exit(1);
}

const dryRun = process.argv.includes("--dry-run");
const all = process.argv.includes("--all");
const BUCKET = "product-images";
const MIN_SIZE = all ? 0 : 300 * 1024; // 300 KB, unless --all
const FOLDERS = [
  { path: "products", maxWidth: 1000 },
  { path: "category-tiles", maxWidth: 500 },
];

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

async function listAll(folder) {
  const all = [];
  let offset = 0;
  const limit = 1000;
  while (true) {
    const { data, error } = await supabase.storage.from(BUCKET).list(folder, {
      limit, offset, sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error(`${folder}: ${error.message}`);
    all.push(...data);
    if (data.length < limit) break;
    offset += limit;
  }
  return all;
}

let totalOld = 0, totalNew = 0, converted = 0, failed = 0;

for (const { path: folder, maxWidth } of FOLDERS) {
  const files = (await listAll(folder)).filter((f) =>
    /\.png$/i.test(f.name) && (f.metadata?.size || 0) > MIN_SIZE);

  console.log(`\n=== ${folder} (${files.length} PNG${all ? "" : " >300KB"}) ===`);

  for (const file of files) {
    const srcPath = `${folder}/${file.name}`;
    const oldSize = file.metadata.size;
    try {
      const { data: blob, error: dlErr } = await supabase.storage.from(BUCKET).download(srcPath);
      if (dlErr) throw new Error(dlErr.message);
      const input = Buffer.from(await blob.arrayBuffer());
      const output = await sharp(input)
        .resize({ width: maxWidth, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();

      const newSize = output.length;
      totalOld += oldSize;
      totalNew += newSize;
      const pct = (100 * (1 - newSize / oldSize)).toFixed(0);
      console.log(`${srcPath}: ${(oldSize / 1024).toFixed(0)}KB -> ${(newSize / 1024).toFixed(0)}KB (-${pct}%)`);

      if (!dryRun) {
        const destPath = srcPath.replace(/\.png$/i, ".webp");
        const { error: upErr } = await supabase.storage.from(BUCKET).upload(destPath, output, {
          contentType: "image/webp",
          cacheControl: "31536000",
          upsert: true,
        });
        if (upErr) throw new Error(upErr.message);
      }
      converted++;
    } catch (e) {
      failed++;
      console.error(`${srcPath}: АЛДАА - ${e.message}`);
    }
  }
}

console.log(`\n${dryRun ? "[DRY RUN] " : ""}Боловсруулсан: ${converted}, алдаатай: ${failed}`);
console.log(`Нийт хэмжээ: ${(totalOld / 1024 / 1024).toFixed(1)}MB -> ${(totalNew / 1024 / 1024).toFixed(1)}MB (хэмнэлт: ${((totalOld - totalNew) / 1024 / 1024).toFixed(1)}MB, ${totalOld ? (100 * (1 - totalNew / totalOld)).toFixed(0) : 0}%)`);
if (dryRun) console.log("\nЭнэ бол dry-run. Бодитоор upload хийхийг хүсвэл --dry-run-гүйгээр ажиллуулна уу. Хуучин .png файлууд хэвээр үлдэнэ.");
