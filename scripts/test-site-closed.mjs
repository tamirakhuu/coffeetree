import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { chromium } from 'playwright';

const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = resolve('dist', '.' + (extname(pathname) ? pathname : '/index.html'));
  try {
    const data = await readFile(file);
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' })[extname(file)] || 'application/octet-stream');
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const base = `http://127.0.0.1:${server.address().port}`;
  await page.route('**/*.supabase.co/**', route => route.abort());

  execSync('npm run build', { env: { ...process.env, VITE_SITE_CLOSED: 'true' }, stdio: 'pipe' });
  for (const path of ['/', '/checkout', '/up']) {
    await page.goto(base + path);
    await page.getByText('Сайт түр хугацаагаар зогссон байна').waitFor();
    assert.equal(await page.locator('nav, input[placeholder="Нэр"]').count(), 0, `${path} must render only the closed notice, no app chrome`);
  }
  console.log('PASS VITE_SITE_CLOSED=true replaces every route with the closed notice');

  execSync('npm run build', { stdio: 'pipe' });
  await page.goto(base + '/');
  await page.getByText('Сайт түр хугацаагаар зогссон байна').waitFor({ state: 'detached', timeout: 1000 }).catch(() => {});
  assert.equal(await page.getByText('Сайт түр хугацаагаар зогссон байна').count(), 0, 'default build (no env var) must not show the closed notice');
  console.log('PASS default build (VITE_SITE_CLOSED unset) is unaffected, dist restored to normal');
} finally {
  await browser?.close();
  await new Promise(r => server.close(r));
}
