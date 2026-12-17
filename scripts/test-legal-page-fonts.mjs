// Бага зэргийн bug: /privacy, /terms хуудсууд App.jsx-ийг дайран өнгөрдөггүй тул
// Ubuntu фонтыг ачаалдаг FONT_IMPORT (App.jsx-ийн <style> шошго) тэнд ажиллахгүй —
// Header/Footer-ийн Ubuntu фонт системийн өгөгдмөл фонт руу унадаг байсан. Шийдэл:
// Ubuntu-г index.html-ийн глобал Google Fonts холбоос руу шилжүүлж бүх route-д адил
// ачаалуулна.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile('index.html', 'utf8');
const [stylesheetLink] = html.match(/<link href="https:\/\/fonts\.googleapis\.com\/css2[^"]*" rel="stylesheet"[^>]*>/) || [];
const [noscriptLink] = html.match(/<noscript><link href="https:\/\/fonts\.googleapis\.com\/css2[^"]*"[^>]*><\/noscript>/) || [];
assert.ok(stylesheetLink, 'index.html must have a Google Fonts stylesheet link');
assert.ok(stylesheetLink.includes('family=Ubuntu'), 'index.html font link must include Ubuntu so every route (including /privacy, /terms) gets it, not only pages routed through App.jsx');
assert.ok(noscriptLink && noscriptLink.includes('family=Ubuntu'), 'the <noscript> fallback font link must also include Ubuntu');
console.log('PASS Ubuntu is loaded globally from index.html, not only inside App.jsx');
