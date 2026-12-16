# Branch Storefronts — Stage 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split cuppa.mn into path-prefixed branch storefronts (`/` = CUPPA, `/up` = UP, `/yarmag` = CUPPA Яармаг) with a first-visit branch selector, per-branch category/brand catalog filtering, per-branch cart/wishlist isolation, and a `branch` tag on every order visible in the shared admin panel. QPay multi-merchant routing (Stage 3) and Яармаг-specific UI polish (Stage 2) are explicitly out of scope here.

**Architecture:** `branch` (`"cuppa" | "up" | "yarmag"`) is derived purely from the URL path prefix (single source of truth, same pattern as the existing `view` object) inside `App.jsx`. A new pure data module (`src/data/branchCatalog.js`) decides, per product/category, which branch(es) it belongs to. `App.jsx` filters the fetched `categories`/`products` through that module once and feeds the result into the existing `DataContext.Provider`, so every page/component that already reads from `DataContext` (Header, CategoryMenu, Home, CategoryPage, BrandPage, CartDrawer, Checkout, WishlistPage) is automatically branch-scoped with zero per-component changes. `routing.js` grows prefix-aware `branchFromPath`/`viewFromLocation`/`pathForView`. Cart/wishlist persist to branch-suffixed `localStorage` keys. The `orders` table and `submit_order` RPC gain a `branch` column/parameter; `admin-panel.html` shows it as a badge.

**Tech Stack:** React 18 + Vite SPA, react-router-dom (location/navigate only, no `<Route>` elements), Supabase Postgres + RPC, plain-JS `public/admin-panel.html`. Tests: plain Node `assert` scripts for pure-function modules, `@electric-sql/pglite` for the SQL/RPC change, Playwright for UI behavior — all following this repo's existing `scripts/test-*.mjs` convention (no test framework is installed; nothing is wired into `package.json` beyond the existing `test:smoke`, so new scripts are run directly with `node scripts/<name>.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-16-branch-storefronts-design.md`

## Global Constraints

- Branch is derived only from the URL; it is never stored in component state as the source of truth (spec: "Branch state").
- `/` must keep working exactly as it does today for anyone who never touches the splash/switcher (spec anti-goal: don't break live CUPPA).
- `/product/:id` and `/brand/:slug` render regardless of the current branch prefix — never gated (spec: "бүтээгдэхүүний дэлгэрэнгүй хуудас салбараар хаалттай биш").
- Category filtering uses `category_id` **by id**, not by name string (spec: "нэрээр биш, яг id-аар").
- Exact category ids (verified against production DB 2026-12-16): `CUPPA_CATEGORY_IDS = [1,3,4,5,8,21,23,19]`, `UP_CATEGORY_IDS = [9,6,24,25]`, `YARMAG_BRAND_ID = 1`.
- Branch-filter rule (confirmed with the user): Яармаг = `brand_id === 1`, always. UP = category in `UP_CATEGORY_IDS` **and** `brand_id !== 1`. CUPPA = category in `CUPPA_CATEGORY_IDS`, **or** (category in `UP_CATEGORY_IDS` **and** `brand_id === 1`).
- `brands` in `DataContext` stays unscoped (full list) — only `categories` and `products` are branch-filtered. (Scoping `brands` risks `BrandPage`'s own `brands.find(b => b.id === brandId)` lookup failing for a brand with zero in-branch products; `products` scoping alone already empties that brand's grid gracefully.)
- `submit_order`'s new `p_branch` parameter must default to `'cuppa'` and must be added as a new trailing parameter — not replacing any existing parameter — so existing callers that omit it keep working.
- Never commit the paused `ebarimt_data` line in `supabase/run-all-updates.sql` (standing project rule, unrelated to this feature — remove it before any commit touching that file, restore after).

## Review Focus

- A product/order submitted through `submit_order` **without** `p_branch` (any existing or future caller) must store `branch = 'cuppa'`, not `null` or an error — covered in Task 3's test.
- A product whose `category_id` is in neither `CUPPA_CATEGORY_IDS` nor `UP_CATEGORY_IDS` (a future category, or bad data) must not crash filtering and must not silently appear in the wrong branch — covered in Task 1's test.
- Switching branch while the cart is non-empty must ask for confirmation and, on cancel, must leave the current branch's cart untouched (not partially cleared) — covered in Task 7's test.
- A direct/bookmarked link to `/product/:id` or `/brand/:slug` must render the product/brand normally even when it does not belong to the branch implied by a bare `/`, `/up`, or `/yarmag` prefix the visitor is otherwise on — covered in Task 4's test.
- Malformed JSON in a branch-specific cart/wishlist `localStorage` key (corrupt data from a previous session) must not crash the app on branch switch — it must fall back to an empty cart/wishlist, matching the existing single-key behavior — covered in Task 5's test.

---

## Task 1: Branch catalog filtering rules

**Files:**
- Create: `src/data/branchCatalog.js`
- Test: `scripts/test-branch-catalog.mjs`

**Interfaces:**
- Produces: `CUPPA_CATEGORY_IDS: number[]`, `UP_CATEGORY_IDS: number[]`, `YARMAG_BRAND_ID: number`, `productInBranch(product: { categoryId: number, brandId: number }, branch: "cuppa"|"up"|"yarmag") => boolean`, `categoryInBranch(categoryId: number, branch: "cuppa"|"up"|"yarmag") => boolean`, `filterForBranch({ categories: Category[], products: Product[] }, branch) => { categories: Category[], products: Product[] }` (shallow-filters both arrays, used by Task 4).

- [ ] **Step 1: Write the failing test**

```js
// scripts/test-branch-catalog.mjs
import assert from 'node:assert/strict';
import { CUPPA_CATEGORY_IDS, UP_CATEGORY_IDS, YARMAG_BRAND_ID, productInBranch, categoryInBranch, filterForBranch } from '../src/data/branchCatalog.js';

// Pomona item in a UP category (6 = Бариста хэрэгсэл) stays out of UP, shows in CUPPA and Яармаг.
const saucePump = { categoryId: 6, brandId: YARMAG_BRAND_ID };
assert.equal(productInBranch(saucePump, 'up'), false);
assert.equal(productInBranch(saucePump, 'cuppa'), true);
assert.equal(productInBranch(saucePump, 'yarmag'), true);

// Ordinary UP product (non-Pomona) in a UP category shows only in UP.
const upKettle = { categoryId: 25, brandId: 4 };
assert.deepEqual(['cuppa', 'up', 'yarmag'].map(b => productInBranch(upKettle, b)), [false, true, false]);

// Ordinary CUPPA product shows only in CUPPA.
const coffee = { categoryId: 1, brandId: 9 };
assert.deepEqual(['cuppa', 'up', 'yarmag'].map(b => productInBranch(coffee, b)), [true, false, false]);

// Category in neither list: excluded from CUPPA and UP; a Pomona item there is Яармаг-only (no overflow, since overflow only applies to known UP categories).
const orphan = { categoryId: 999, brandId: 9 };
assert.deepEqual(['cuppa', 'up', 'yarmag'].map(b => productInBranch(orphan, b)), [false, false, false]);
const orphanPomona = { categoryId: 999, brandId: YARMAG_BRAND_ID };
assert.deepEqual(['cuppa', 'up', 'yarmag'].map(b => productInBranch(orphanPomona, b)), [false, false, true]);

// categoryInBranch: Яармаг has no category nav (brand-only storefront).
assert.equal(categoryInBranch(1, 'cuppa'), true);
assert.equal(categoryInBranch(1, 'up'), false);
assert.equal(categoryInBranch(1, 'yarmag'), false);
assert.equal(categoryInBranch(9, 'up'), true);

// filterForBranch shallow-filters both arrays together.
const scoped = filterForBranch({
  categories: [{ id: 1, name: 'Кофе' }, { id: 9, name: 'Цай/Цайны хэрэгсэл' }],
  products: [coffee, upKettle, saucePump],
}, 'up');
assert.deepEqual(scoped.categories.map(c => c.id), [9]);
assert.deepEqual(scoped.products, [upKettle]);

console.log('PASS branchCatalog filtering rules');
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node scripts/test-branch-catalog.mjs`
Expected: FAIL (Cannot find module `../src/data/branchCatalog.js`)

- [ ] **Step 3: Implement `src/data/branchCatalog.js`**

Export the constants and the three functions from the Interfaces block, implementing exactly the Global Constraints' branch-filter rule. `filterForBranch` is a thin wrapper: `categories.filter(c => categoryInBranch(c.id, branch))` and `products.filter(p => productInBranch(p, branch))`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node scripts/test-branch-catalog.mjs`
Expected: `PASS branchCatalog filtering rules`

- [ ] **Step 5: Commit**

```bash
git add src/data/branchCatalog.js scripts/test-branch-catalog.mjs
git commit -m "feat: add branch catalog filtering rules for CUPPA/UP/Яармаг"
```

---

## Task 2: Branch-prefix routing

**Files:**
- Modify: `src/routing.js`
- Test: `scripts/test-branch-routing.mjs`

**Interfaces:**
- Consumes: nothing new.
- Produces: `BRANCH_ROOTS: { cuppa: "/", up: "/up", yarmag: "/yarmag" }`, `BRANCH_LABELS: { cuppa: "CUPPA", up: "UP", yarmag: "Яармаг" }`, `branchFromPath(pathname: string) => "cuppa"|"up"|"yarmag"`. `viewFromLocation(pathname, search)` and `pathForView(view, brands, branch = "cuppa")` keep their existing return shapes but strip/add the `/up`/`/yarmag` prefix (new third parameter on `pathForView`; existing two-argument call sites in `LegalLayout.jsx` keep working via the default).

- [ ] **Step 1: Write the failing test**

```js
// scripts/test-branch-routing.mjs
import assert from 'node:assert/strict';
import { branchFromPath, viewFromLocation, pathForView } from '../src/routing.js';

assert.equal(branchFromPath('/'), 'cuppa');
assert.equal(branchFromPath('/category/3'), 'cuppa');
assert.equal(branchFromPath('/up'), 'up');
assert.equal(branchFromPath('/up/category/3'), 'up');
assert.equal(branchFromPath('/yarmag'), 'yarmag');
assert.equal(branchFromPath('/yarmag/product/5'), 'yarmag');

assert.deepEqual(viewFromLocation('/up/category/3', ''), { name: 'category', categoryId: 3 });
assert.deepEqual(viewFromLocation('/up', ''), { name: 'home' });
assert.deepEqual(viewFromLocation('/yarmag/product/5', ''), { name: 'product', productId: 5 });
assert.deepEqual(viewFromLocation('/category/3', ''), { name: 'category', categoryId: 3 });

assert.equal(pathForView({ name: 'category', categoryId: 3 }, [], 'up'), '/up/category/3');
assert.equal(pathForView({ name: 'home' }, [], 'up'), '/up');
assert.equal(pathForView({ name: 'home' }, [], 'cuppa'), '/');
assert.equal(pathForView({ name: 'product', productId: 5 }, [], 'yarmag'), '/yarmag/product/5');
assert.equal(pathForView({ name: 'checkout' }, []), '/checkout'); // default branch param still works for existing callers

console.log('PASS branch-prefix routing');
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node scripts/test-branch-routing.mjs`
Expected: FAIL (`branchFromPath is not a function` / assertion failures)

- [ ] **Step 3: Implement branch-prefix handling in `src/routing.js`**

Add `BRANCH_ROOTS`, `BRANCH_LABELS`, `branchFromPath` (checks `/up` / `/up/...` and `/yarmag` / `/yarmag/...` prefixes, else `"cuppa"`). Add a private helper that strips a recognized prefix from a pathname (returning `/` when nothing is left), and use it at the top of `viewFromLocation` before the existing `pathname.match(...)` chain (match against the stripped path, not the raw one). Give `pathForView` a third parameter `branch = "cuppa"`; compute the existing switch's result as before (call it `inner`), then return `inner === "/" ? (BRANCH_ROOTS[branch] || "/") : (branch === "cuppa" ? inner : BRANCH_ROOTS[branch] + inner)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node scripts/test-branch-routing.mjs`
Expected: `PASS branch-prefix routing`

- [ ] **Step 5: Commit**

```bash
git add src/routing.js scripts/test-branch-routing.mjs
git commit -m "feat: support /up and /yarmag URL prefixes in routing"
```

---

## Task 3: `orders.branch` column and `submit_order` RPC parameter

**Files:**
- Modify: `supabase/run-all-updates.sql` (new `alter table orders add column` near line 84; `submit_order` function block, lines 475-626)
- Test: `scripts/test-submit-order-branch.mjs`

**Interfaces:**
- Produces: `orders.branch text not null default 'cuppa'`; `submit_order(..., p_district, p_khoroo, p_location_lat, p_location_lng, p_branch text default 'cuppa')` (13th parameter, appended last). Behavior unchanged for every existing parameter.

- [ ] **Step 1: Write the failing test**

```js
// scripts/test-submit-order-branch.mjs
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';

const db = new PGlite();
try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.email() returns text language sql as $$ select null::text $$;
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean);
    create table storage.objects(id bigint, bucket_id text);
    create publication supabase_realtime;
  `);
  const schema = await readFile('supabase-schema.sql', 'utf8');
  await db.exec(schema.slice(schema.indexOf('  create table admins ('), schema.indexOf('  alter table admins enable row level security;')));
  await db.exec('alter table products drop column coffee_sizes, drop column size, drop column bulk_unit_price, drop column discount_ends_at;');
  const migration = await readFile('supabase/run-all-updates.sql', 'utf8');
  await db.exec(migration);

  await db.exec(`insert into products(id, name, unit_label, unit_price, warehouse_unit_stock, web_unit_stock) values (1, 'Test product', 'ширхэг', 1000, 1000, 1000);`);

  const items = JSON.stringify([{ product_id: 1, option_type: 'unit', qty: 1 }]);
  const submitWithBranch = (branch) => db.query(
    `select submit_order($1, $2, null, 'individual', null, 'pickup', $3::jsonb, $4, null, null, null, null, $5) as r`,
    ['Test', '99000001', items, randomUUID(), branch]
  );
  const submitNoBranch = () => db.query(
    `select submit_order($1, $2, null, 'individual', null, 'pickup', $3::jsonb, $4) as r`,
    ['Test', '99000002', items, randomUUID()]
  );

  const { rows: [{ r: r1 }] } = await submitWithBranch('up');
  const { rows: upRows } = await db.query('select branch from orders where order_number = $1', [r1.orderNumber]);
  assert.equal(upRows[0].branch, 'up', 'explicit p_branch must be stored');

  const { rows: [{ r: r2 }] } = await submitNoBranch();
  const { rows: defaultRows } = await db.query('select branch from orders where order_number = $1', [r2.orderNumber]);
  assert.equal(defaultRows[0].branch, 'cuppa', 'omitted p_branch must default to cuppa, not null');

  console.log('PASS submit_order stores and defaults branch');
} catch (error) {
  console.error(error.message, error.where || '', error.detail || '', error.position || '');
  process.exitCode = 1;
} finally {
  await db.close();
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node scripts/test-submit-order-branch.mjs`
Expected: FAIL (`column "branch" does not exist` or function signature mismatch)

- [ ] **Step 3: Add the `branch` column and extend `submit_order` in `supabase/run-all-updates.sql`**

Near the existing `alter table orders add column if not exists delivery_fee numeric default 0;` (line 84), add: `alter table orders add column if not exists branch text not null default 'cuppa';`

In the `submit_order` block: add a third `drop function if exists submit_order(text, text, text, text, text, text, jsonb, uuid, text, text, double precision, double precision);` below the two existing drop lines (475-476) — required because adding a parameter changes the function's identifying signature, so without this drop Postgres creates a second overloaded function instead of replacing the current one (exactly why the two drops above it already exist for older arities). Add `p_branch text default 'cuppa'` as the 13th parameter (after `p_location_lng`). In the `insert into orders (...)` statement (line 601), add `branch` to the column list and `coalesce(p_branch, 'cuppa')` to the matching `values (...)` list. Update the `grant execute on function public.submit_order(...)` line (626) to append `, text` to its type list.

- [ ] **Step 4: Run test to verify it passes**

Run: `node scripts/test-submit-order-branch.mjs`
Expected: `PASS submit_order stores and defaults branch`

Also run: `node scripts/test-submit-order-rate-limit.mjs` (pre-existing test over the same function) to confirm it still runs against the new signature.

- [ ] **Step 5: Commit**

Remove the paused `ebarimt_data` line from `supabase/run-all-updates.sql` before staging (per standing project rule), commit, then restore it.

```bash
git add supabase/run-all-updates.sql scripts/test-submit-order-branch.mjs
git commit -m "feat: add orders.branch column and submit_order p_branch parameter"
```

---

## Task 4: Branch-scoped `DataContext` in `App.jsx`

**Files:**
- Modify: `src/App.jsx` (imports; add `branch` derivation near line 40; add a `scopedData` memo; swap `DataContext.Provider value={data}` → `value={scopedData}` at line 291; swap `SearchPage`'s `products={data.products}` prop at line 257 → `products={scopedData.products}`)
- Test: extend `scripts/test-lazy-loading.mjs`

**Interfaces:**
- Consumes: `branchFromPath` (Task 2), `filterForBranch` (Task 1).
- Produces: a `branch` value and `scopedData` object available in `App.jsx` for Task 5, 6, 7 to consume.

- [ ] **Step 1: Write the failing test**

Extend the mock fixture in `scripts/test-lazy-loading.mjs` (around line 23, where `product` is defined) by adding a second category and a second product so both `/up` and `/yarmag` have real content to render, then add both paths to the `routes` array (line 44) and a per-path assertion branch (alongside the existing `if (path === '/product/1')` / `if (path === '/')` blocks at lines 52-56):

```js
// after the existing `categories`/`products` fulfiller data (line 29), the fixture becomes:
const categories = [{ id: 1, name: 'Кофе', icon: 'CoffeeBean' }, { id: 9, name: 'Цай/Цайны хэрэгсэл', icon: 'CoffeeBean' }];
const brands = [{ id: 1, name: 'Test Brand' }, { id: 3, name: 'Tea Brand' }];
const upProduct = { ...product, id: 2, name: 'Test Tea', category_id: 9, brand_id: 3, tag: null };
const products = [product, upProduct];
// route fulfiller: { categories, subcategories: [{ category_id: 1, name: 'Beans' }], brands, products }[table] || []

const routes = ['/', '/up', '/yarmag', '/category/1', ...]; // insert '/up','/yarmag' after '/'
...
if (path === '/up') {
  assert.ok((await page.locator('main').innerText()).includes('Test Tea'), 'UP branch must show the UP product');
  assert.ok(!(await page.locator('main').innerText()).includes('Test Coffee'), 'UP branch must not show the CUPPA product');
}
if (path === '/yarmag') {
  assert.ok((await page.locator('main').innerText()).includes('Test Coffee'), 'Yarmag branch must show the Pomona(brand_id=1) product');
  assert.ok(!(await page.locator('main').innerText()).includes('Test Tea'), 'Yarmag branch must not show the non-Pomona UP product');
}
if (path === '/product/2') {
  assert.ok((await page.locator('main').innerText()).includes('Test Tea'), 'Product detail must render regardless of current branch');
}
```

Also append `'/product/2'` to the `routes` array (a UP-branch product, fetched while still iterating from a `/` position in the array — proves detail pages aren't branch-gated per the Global Constraints).

Note: `YARMAG_BRAND_ID` is `1`, which happens to equal the existing mock product's `brand_id` — no fixture change needed to make `product` ("Test Coffee") double as the Yarmag-branch's test item.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:smoke`
Expected: FAIL on `/up` or `/yarmag` (either empty-page assertion from the existing generic check, or the new per-path assertions, since `App.jsx` doesn't scope data yet)

- [ ] **Step 3: Implement branch scoping in `src/App.jsx`**

Add import `{ branchFromPath } from "./routing.js"` (merge into the existing `routing.js` import) and `{ filterForBranch } from "./data/branchCatalog.js"`. After `const view = viewFromLocation(...)` (line 40), add `const branch = branchFromPath(location.pathname);`. After `data`/`dataStatus` state, add `const scopedData = useMemo(() => ({ ...data, ...filterForBranch(data, branch) }), [data, branch]);` (spreads `data` first so `brands` passes through unscoped, then overwrites `categories`/`products` with the filtered versions). Change line 291 `<DataContext.Provider value={data}>` to `value={scopedData}`. Change line 257's `products={data.products}` to `products={scopedData.products}`. Leave every other `data.products`/`data.brands`/`data.categories` reference in `App.jsx` (cart subtotal, `freePumpProducts`, `submitOrder`, `ProductDetail`'s product lookup, `BrandPage`'s brand-slug lookup) untouched — they must keep using the raw, unscoped `data` so cart math, order submission, and direct product/brand links keep working across branches.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:smoke`
Expected: all routes PASS, including the new `/up`, `/yarmag`, `/product/2` assertions

- [ ] **Step 5: Commit**

```bash
git add src/App.jsx scripts/test-lazy-loading.mjs
git commit -m "feat: scope DataContext categories/products by branch"
```

---

## Task 5: Per-branch cart/wishlist isolation

**Files:**
- Modify: `src/App.jsx` (cart/wishlist state init at lines 42-47, persistence effects at lines 134-139)
- Test: Create `scripts/test-branch-cart-isolation.mjs`

**Interfaces:**
- Consumes: `branch` (Task 4).
- Produces: cart/wishlist `localStorage` keys `cuppa:cart:guest` / `cuppa:wishlist:guest` for the `cuppa` branch (unchanged, so existing carts aren't lost) and `cuppa:cart:guest:<branch>` / `cuppa:wishlist:guest:<branch>` for `up`/`yarmag`.

- [ ] **Step 1: Write the failing test**

```js
// scripts/test-branch-cart-isolation.mjs — reuses the same static-server + route-mocking
// pattern as scripts/test-lazy-loading.mjs (local http server over dist/, Supabase REST/RPC
// routes fulfilled from an in-memory fixture, websocket routes closed immediately).
// Fixture: one CUPPA product (id 1, category_id 1) and one UP product (id 2, category_id 9, brand_id 3).
...
await page.goto(base + '/');
await page.evaluate(() => localStorage.setItem('cuppa:cart:guest', JSON.stringify([{ productId: 1, optionType: 'unit', qty: 1 }])));
await page.reload();
// (cart badge shows 1 item under /)
await page.goto(base + '/up');
assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('cuppa:cart:guest:up') || '[]').length), 0, 'UP branch must start with its own empty cart');
// add the UP product to cart while on /up
...add-to-cart interaction on product id 2...
assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('cuppa:cart:guest:up'))[0].productId), 2);
await page.goto(base + '/');
assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('cuppa:cart:guest'))[0].productId), 1, 'CUPPA cart must be untouched by the UP branch cart');

// malformed JSON in a branch key must not crash
await page.evaluate(() => localStorage.setItem('cuppa:cart:guest:yarmag', '{not json'));
await page.goto(base + '/yarmag');
await page.locator('main').waitFor();
assert.equal(await page.getByRole('alert').count(), 0, 'corrupt branch cart key must not crash the app');

console.log('PASS per-branch cart isolation');
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node scripts/test-branch-cart-isolation.mjs`
Expected: FAIL (cart leaks across branches; both branches currently share `cuppa:cart:guest`)

- [ ] **Step 3: Implement branch-namespaced cart/wishlist storage in `src/App.jsx`**

Add helpers: `const cartKey = (b) => b === "cuppa" ? "cuppa:cart:guest" : \`cuppa:cart:guest:${b}\`;` and the equivalent `wishlistKey`. Add `const loadJSON = (key) => { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : []; } catch (e) { return []; } };` (same failure handling the existing lazy initializers already use). Change the `cart`/`wishlist` `useState` initializers (lines 42-47) to `useState(() => loadJSON(cartKey(branch)))` / `useState(() => loadJSON(wishlistKey(branch)))`. Add a `useRef(branch)` tracking the previous branch, and a `useEffect` keyed on `[branch]` that, when `branch` actually changed since the last render, calls `setCart(loadJSON(cartKey(branch)))` and `setWishlist(loadJSON(wishlistKey(branch)))`. Change the two persistence effects (lines 134-139) to depend on `[cart, branch]` / `[wishlist, branch]` and write to `cartKey(branch)` / `wishlistKey(branch)` instead of the hardcoded strings.

- [ ] **Step 4: Run test to verify it passes**

Run: `node scripts/test-branch-cart-isolation.mjs`
Expected: `PASS per-branch cart isolation`

Also run: `npm run test:smoke` (its existing cart-persistence assertion at line 73 reads `cuppa:cart:guest` directly on the default `/` branch, so it must keep passing unchanged).

- [ ] **Step 5: Commit**

```bash
git add src/App.jsx scripts/test-branch-cart-isolation.mjs
git commit -m "feat: isolate cart and wishlist storage per branch"
```

---

## Task 6: Thread `branch` into order submission

**Files:**
- Modify: `src/api.js` (`submitOrder` function, lines 94-122)
- Modify: `src/App.jsx` (`handleConfirm`, line 189)

**Interfaces:**
- Consumes: `branch` (Task 4), `p_branch` RPC parameter (Task 3).
- Produces: `submitOrder({ form, cart, products, requestId, branch })` — new required-by-convention `branch` field in the options object (callers omitting it get `undefined`, which the RPC itself defaults to `'cuppa'` server-side, so this is non-breaking even before this task's one call site is updated).

- [ ] **Step 1: Update `submitOrder` in `src/api.js`**

Add `branch` to the destructured parameter list (line 94: `export async function submitOrder({ form, cart, products, requestId, branch })`) and add `p_branch: branch,` to the `supabase.rpc("submit_order", { ... })` call object (after `p_location_lng`, line 118).

- [ ] **Step 2: Pass `branch` from `App.jsx`**

Change line 189's call to `submitOrder({ form, cart: orderCart, products: data.products, requestId, branch })`.

- [ ] **Step 3: Verify by reading, not a new test**

This is a straight parameter pass-through with no branching logic of its own; Task 3's SQL test already proves the RPC parameter works end-to-end, and Task 4 already proves `branch` is computed correctly in `App.jsx`. Run `npm run build` to confirm no syntax/type errors, and re-read the two changed call sites to confirm `branch` is in scope at both.

- [ ] **Step 4: Commit**

```bash
git add src/api.js src/App.jsx
git commit -m "feat: record the originating branch on submitted orders"
```

---

## Task 7: Branch selector splash + Header switcher

**Files:**
- Create: `src/pages/BranchSelect.jsx`
- Modify: `src/App.jsx` (render `BranchSelect` instead of `Home` on first visit to `/`; pass `branch`/`onSwitchBranch` to `Header`)
- Modify: `src/components/Header.jsx` (accept `branch`, `onSwitchBranch` props; render switcher)
- Test: extend `scripts/test-branch-cart-isolation.mjs` (rename considerations aside, append to the same file since it already has the right fixture/server scaffolding) — or create `scripts/test-branch-selection.mjs` reusing the same pattern; name it `scripts/test-branch-selection.mjs` to keep Task 5's file focused on storage only.

**Interfaces:**
- Consumes: `BRANCH_ROOTS`, `BRANCH_LABELS` (Task 2).
- Produces: `BranchSelect({ onChoose: (branch) => void })` — renders 3 buttons with accessible names `"CUPPA сонгох"`, `"UP сонгох"`, `"CUPPA Яармаг сонгох"`. `Header({ ..., branch, onSwitchBranch: (branch) => void })` — renders a button with accessible name `"Салбар сэлгэх"` whose visible text is `BRANCH_LABELS[branch]`; clicking it opens a small menu with 3 buttons labelled `"CUPPA"`, `"UP"`, `"CUPPA Яармаг"`, each calling `onSwitchBranch` with the corresponding branch key.

- [ ] **Step 1: Write the failing test**

```js
// scripts/test-branch-selection.mjs (same static-server/route-mock scaffolding as
// scripts/test-lazy-loading.mjs; fixture: one CUPPA product, one UP product as in Task 4/5)
...
await page.addInitScript(() => localStorage.clear());
await page.goto(base + '/');
await page.getByRole('button', { name: 'UP сонгох' }).click();
await page.waitForURL('**/up');
assert.equal(await page.evaluate(() => localStorage.getItem('cuppa:branch:chosen')), 'up');

await page.goto(base + '/');
assert.equal(await page.getByRole('button', { name: 'UP сонгох' }).count(), 0, 'splash must not reappear once a branch was chosen');

// switcher: from /up, jump to /yarmag
await page.goto(base + '/up');
await page.getByRole('button', { name: 'Салбар сэлгэх' }).click();
await page.getByRole('button', { name: 'CUPPA Яармаг', exact: true }).click();
await page.waitForURL('**/yarmag');

// cart-guard: add an item on /yarmag, try to switch to CUPPA, cancel the confirm, must stay on /yarmag with cart intact
...add product to cart...
page.once('dialog', dialog => dialog.dismiss());
await page.getByRole('button', { name: 'Салбар сэлгэх' }).click();
await page.getByRole('button', { name: 'CUPPA', exact: true }).click();
await page.waitForTimeout(200);
assert.ok(page.url().endsWith('/yarmag'), 'cancelling the switch-branch confirm must not navigate away');
assert.notEqual(await page.evaluate(() => localStorage.getItem('cuppa:cart:guest:yarmag')), null, 'cart must survive a cancelled branch switch');

console.log('PASS branch selector splash and switcher');
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node scripts/test-branch-selection.mjs`
Expected: FAIL (no splash screen / switcher exist yet)

- [ ] **Step 3: Implement `src/pages/BranchSelect.jsx`**

A simple component with 3 buttons (CUPPA / UP / CUPPA Яармаг), each calling `onChoose("cuppa" | "up" | "yarmag")`. No routing logic inside it — purely presentational, matching this codebase's existing page-component style (plain inline `style={{...}}`, no CSS module, consistent with `Home.jsx`/`BestsellerPage.jsx`).

- [ ] **Step 4: Wire the splash and switcher into `src/App.jsx`**

Add `BRANCH_ROOTS` to the existing `"./routing.js"` import (line 7) alongside `branchFromPath`. Add `const [branchChosen, setBranchChosen] = useState(() => !!localStorage.getItem("cuppa:branch:chosen"));`. Add a handler:
```js
const handleSwitchBranch = (target) => {
  if (target === branch) return;
  if (cart.length && !window.confirm("Салбар солиход одоогийн сагс хадгалагдана. Үргэлжлүүлэх үү?")) return;
  localStorage.setItem("cuppa:branch:chosen", target);
  setBranchChosen(true);
  navigate(BRANCH_ROOTS[target]);
};
```
In the `view.name` if/else-if chain, before the `view.name === "home"` branch, add: `if (view.name === "home" && branch === "cuppa" && !branchChosen) { body = <BranchSelect onChoose={(b) => { localStorage.setItem("cuppa:branch:chosen", b); setBranchChosen(true); if (b !== "cuppa") navigate(BRANCH_ROOTS[b]); }} />; }`. Pass `branch={branch}` and `onSwitchBranch={handleSwitchBranch}` to `<Header .../>` (line 294).

- [ ] **Step 5: Implement the switcher in `src/components/Header.jsx`**

Add `branch`, `onSwitchBranch` to the destructured props. Add local `const [branchMenuOpen, setBranchMenuOpen] = useState(false);`. Render a button (near the logo or icons group) with `aria-label="Салбар сэлгэх"` showing `BRANCH_LABELS[branch]`, toggling `branchMenuOpen`; when open, render 3 buttons (`"CUPPA"`, `"UP"`, `"CUPPA Яармаг"`) each calling `onSwitchBranch("cuppa"|"up"|"yarmag")` and closing the menu. Import `BRANCH_LABELS` from `"../routing.js"`.

- [ ] **Step 6: Run test to verify it passes**

Run: `node scripts/test-branch-selection.mjs`
Expected: `PASS branch selector splash and switcher`

Also run: `npm run test:smoke` — the existing fixture never sets `cuppa:branch:chosen`, so confirm its `/` assertions still pass (the splash will now render instead of Home there; if this breaks the existing smoke test's `/` content assertions, add `localStorage.setItem('cuppa:branch:chosen', 'cuppa')` to that test's existing `addInitScript` block at line 35-38 so it continues to exercise `Home` on `/` as it did before).

- [ ] **Step 7: Commit**

```bash
git add src/pages/BranchSelect.jsx src/App.jsx src/components/Header.jsx scripts/test-branch-selection.mjs scripts/test-lazy-loading.mjs
git commit -m "feat: add branch selector splash screen and header switcher"
```

---

## Task 8: Admin panel branch badge

**Files:**
- Modify: `public/admin-panel.html` (`renderOrders()`, around line 1874)
- Test: Create `scripts/test-admin-order-branch-badge.mjs`

**Interfaces:**
- Consumes: `orders[].branch` (Task 3's new column; already included for free since the existing fetch is `select('*')`).

- [ ] **Step 1: Write the failing test**

Following the isolated-extraction pattern used by `scripts/test-admin-discount.mjs`: slice `renderOrders`, `statusesFor`, `statusLabel`, `fmt`, `escapeHtml`, `brandNameForProduct` function bodies out of `public/admin-panel.html`, stub `orders`/`orderItems`/the DOM ids they touch (`orderTable`, `orderSearch`, `orderCount`), call `renderOrders()` with one `cuppa`-branch and one `up`-branch mock order, and assert the UP order's row includes a visible "UP" badge while the CUPPA order's row does not.

```js
// scripts/test-admin-order-branch-badge.mjs
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const html = await readFile('public/admin-panel.html', 'utf8');
const ordersCode = html.slice(html.indexOf('function renderOrders('), html.indexOf('function salesReportOrders('));
// + whatever helper functions (fmt, escapeHtml, brandNameForProduct, statusesFor, statusLabel) renderOrders calls, sliced the same way.
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.setContent('<input id="orderSearch"><div id="orderCount"></div><table><tbody id="orderTable"></tbody></table>');
  await page.addScriptTag({ content: `
    let orders = [
      { order_number: 'CP1', customer_name: 'A', phone: '1', subtotal: 1000, delivery_fee: 0, status: 'pending', receipt_type: 'individual', delivery_method: 'pickup', created_at: new Date().toISOString(), branch: 'cuppa' },
      { order_number: 'CP2', customer_name: 'B', phone: '2', subtotal: 1000, delivery_fee: 0, status: 'pending', receipt_type: 'individual', delivery_method: 'pickup', created_at: new Date().toISOString(), branch: 'up' },
    ];
    let orderItems = [];
    ${/* helper stubs/bodies */''}
    ${ordersCode}
    renderOrders();
  ` });
  const rows = await page.locator('#orderTable tr').allInnerTexts();
  assert.ok(!rows[0].includes('UP'), 'CUPPA order must not show a branch badge');
  assert.ok(rows[1].includes('UP'), 'UP order must show a UP branch badge');
  console.log('PASS admin order list shows branch badge');
} finally {
  await browser.close();
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node scripts/test-admin-order-branch-badge.mjs`
Expected: FAIL (no badge text present)

- [ ] **Step 3: Add the branch badge in `renderOrders()`**

In the row template (around line 1874), before the closing of the order-number `<td>`, add:
```js
const branchBadge = o.branch && o.branch !== 'cuppa' ? `<span class="badge" style="background:#EFE6D8;color:#6B4226;margin-left:6px">${o.branch === 'up' ? 'UP' : 'Яармаг'}</span>` : '';
```
and append `${branchBadge}` right after the existing `order-num-btn` button markup in that `<td>`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node scripts/test-admin-order-branch-badge.mjs`
Expected: `PASS admin order list shows branch badge`

- [ ] **Step 5: Commit**

```bash
git add public/admin-panel.html scripts/test-admin-order-branch-badge.mjs
git commit -m "feat: show branch badge on orders in admin panel"
```

---

## Final check

Run `npm run test:smoke` once more after Task 8 to confirm the full existing regression suite still passes end to end, then run every new `scripts/test-branch-*.mjs` and `scripts/test-admin-order-branch-badge.mjs` script together as a final sanity pass before reporting Stage 1 done.
