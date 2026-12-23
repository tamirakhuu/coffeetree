# Product Extra Branches Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an admin mark a product as also visible on another storefront branch (CUPPA/UP/Яармаг) beyond the one it's naturally assigned to via category/brand.

**Architecture:** A new `products.extra_branches text[]` column holds admin-chosen extra branch keys. `productInBranch()` OR's this into its existing derived-membership check. The admin product-edit form gets three checkboxes that read/write this column via the existing save path.

**Tech Stack:** Postgres/Supabase (PGlite for tests), plain-JS admin panel (Playwright tests), React (`src/data/branchCatalog.js`, `src/api.js`), Node `assert` scripts for unit tests.

**Spec:** `docs/superpowers/specs/2026-12-21-product-extra-branches-design.md`

## Global Constraints

- Branch keys are exactly `'cuppa'`, `'up'`, `'yarmag'` — no other values are valid (matches `BRANCH_LABELS`/`BRANCH_ROOTS` in `src/routing.js` and the existing `orders.branch` check constraint).
- `extra_branches` is additive only: it must never override or replace the existing category/brand-derived branch membership, only add to it.
- `run-all-updates.sql` must remain idempotent — applying it twice must not error (the test harness already does this automatically).
- The two SQL files (`supabase-schema.sql`, `supabase/run-all-updates.sql`) must each independently produce a working `products` table with this column — `supabase-schema.sql` is a from-scratch create, `run-all-updates.sql` is an idempotent migration applied on top of an existing DB.

## Review Focus

- A product whose `extra_branches` already includes the branch it's naturally in (redundant, e.g. admin checks a box for a branch it's already shown in) — must not error, product must simply still show there. (Task 2 test)
- A write that bypasses the admin checkboxes (direct SQL/API) with an invalid branch string (e.g. a typo) — the DB must reject it, not silently store garbage. (Task 1 test)
- An existing product row from before this migration has no `extra_branches` value set — `shapeProduct()` must default it to `[]`, not throw or return `undefined`. (Task 2 test)
- Admin unchecking all three checkboxes on a product that previously had `extra_branches` set — must save as `[]`, not silently keep the old value. (Task 3 test)
- `extra_branches` must only affect product-list membership (`productInBranch`), never category-list membership (`categoryInBranch`) — a cross-listed product must not cause its origin category to appear in the target branch's category navigation. (Task 2 test)

---

### Task 1: Database schema

**Files:**
- Modify: `supabase-schema.sql` (the `products` table definition, after the `extra_subcategory text,` line)
- Modify: `supabase/run-all-updates.sql` (near the existing `alter table products add column if not exists unit_original_price numeric;` / `box_original_price` lines)
- Test: `scripts/test-coffee-sql.mjs`

**Interfaces:**
- Produces: `products.extra_branches` — a Postgres `text[]`, `not null default '{}'`, constrained so every element is one of `'cuppa'`, `'up'`, `'yarmag'`. Later tasks read/write this column by that exact name.

- [ ] **Step 1: Write the failing test**

In `scripts/test-coffee-sql.mjs`, after the existing `assert.equal((await db.query("select has_function_privilege('anon', 'restore_stock(bigint,text,int)', 'execute') as allowed")).rows[0].allowed, false);` line and before `await db.exec(await readFile('supabase/tests/coffee_sizes.sql', 'utf8'));`, add:

```js
await db.exec("insert into products(id,name,warehouse_unit_stock) values (92001,'Extra branches default',0)");
assert.deepEqual((await db.query('select extra_branches from products where id=92001')).rows[0].extra_branches, [], 'extra_branches defaults to empty');
await db.exec("update products set extra_branches = array['up'] where id=92001");
assert.deepEqual((await db.query('select extra_branches from products where id=92001')).rows[0].extra_branches, ['up']);
await assert.rejects(db.exec("update products set extra_branches = array['pomona'] where id=92001"), /violates check constraint|products_extra_branches_check/, 'an unknown branch key must be rejected');
console.log('PASS products.extra_branches defaults to empty, accepts known branch keys, rejects unknown ones');
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node scripts/test-coffee-sql.mjs node_modules/@electric-sql/pglite`
Expected: FAIL — `column "extra_branches" does not exist`

- [ ] **Step 3: Add the column**

In `supabase-schema.sql`, in the `create table products (...)` block, directly after the `extra_subcategory text,` line, add:

```sql
    extra_branches text[] not null default '{}' check (extra_branches <@ array['cuppa','up','yarmag']::text[]),
```

In `supabase/run-all-updates.sql`, near the existing `alter table products add column if not exists unit_original_price numeric;` line, add (mirroring the `drop constraint if exists` / `add constraint` idempotent pattern already used for `training_registrations_training_type_check` elsewhere in this file):

```sql
alter table products add column if not exists extra_branches text[] not null default '{}';
alter table products drop constraint if exists products_extra_branches_check;
alter table products add constraint products_extra_branches_check check (extra_branches <@ array['cuppa','up','yarmag']::text[]);
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node scripts/test-coffee-sql.mjs node_modules/@electric-sql/pglite`
Expected: PASS — includes `PASS products.extra_branches defaults to empty, accepts known branch keys, rejects unknown ones`, and every other line in the file still prints `PASS` (the file already runs the migration twice, so idempotency is covered by the existing run).

- [ ] **Step 5: Commit**

```bash
git add supabase-schema.sql supabase/run-all-updates.sql scripts/test-coffee-sql.mjs
git commit -m "feat: add products.extra_branches column for cross-branch display"
```

---

### Task 2: Branch-derivation logic and API mapping

**Files:**
- Modify: `src/data/branchCatalog.js` (`productInBranch`)
- Modify: `src/api.js` (`shapeProduct`)
- Test: `scripts/test-branch-catalog.mjs`

**Interfaces:**
- Consumes: the `extra_branches` column from Task 1 (by name, via `r.extra_branches` in `shapeProduct`).
- Produces: `product.extraBranches` (a `string[]`, possibly empty) on every shaped product object — `productInBranch` and any other consumer read this exact camelCase field name.

- [ ] **Step 1: Write the failing tests**

In `scripts/test-branch-catalog.mjs`, add `shapeProduct` to the import from `'../src/api.js'`, then add (before the final `console.log('PASS branchCatalog filtering rules');` line, or replace it with a new one after these):

```js
// shapeProduct maps extra_branches to extraBranches, defaulting missing/null to [].
assert.deepEqual(shapeProduct({}).extraBranches, []);
assert.deepEqual(shapeProduct({ extra_branches: ['up'] }).extraBranches, ['up']);

// extraBranches is additive: a CUPPA product also listed as extra in UP shows in both.
const cuppaProductAlsoUp = { categoryId: 1, brandId: 9, extraBranches: ['up'] };
assert.deepEqual(['cuppa', 'up', 'yarmag'].map(b => productInBranch(cuppaProductAlsoUp, b)), [true, true, false]);

// Redundant extraBranches entry (branch it's already naturally in) must not change the result or error.
const redundant = { categoryId: 1, brandId: 9, extraBranches: ['cuppa'] };
assert.deepEqual(['cuppa', 'up', 'yarmag'].map(b => productInBranch(redundant, b)), [true, false, false]);

// extraBranches can add a non-Pomona CUPPA product to Яармаг too.
const cuppaProductAlsoYarmag = { categoryId: 1, brandId: 9, extraBranches: ['yarmag'] };
assert.deepEqual(['cuppa', 'up', 'yarmag'].map(b => productInBranch(cuppaProductAlsoYarmag, b)), [true, false, true]);

// extraBranches only ever affects product membership, never category membership: the category list for
// a branch a product was merely cross-listed into stays unaffected.
const scopedWithCrossListing = filterForBranch({
  categories: [{ id: 1, name: 'Кофе' }, { id: 9, name: 'Цай/Цайны хэрэгсэл' }],
  products: [cuppaProductAlsoUp],
}, 'up');
assert.deepEqual(scopedWithCrossListing.categories.map(c => c.id), [9], 'cross-listing a product into UP must not pull its CUPPA category into UP category nav');
assert.deepEqual(scopedWithCrossListing.products, [cuppaProductAlsoUp]);

console.log('PASS branchCatalog extraBranches cross-listing and shapeProduct mapping');
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node scripts/test-branch-catalog.mjs`
Expected: FAIL — `shapeProduct(...).extraBranches` is `undefined`, not `[]`

- [ ] **Step 3: Implement**

In `src/api.js`, in `shapeProduct()`, next to the existing `extraCategoryId: r.extra_category_id || null, extraSub: r.extra_subcategory || '',` line, add:

```js
extraBranches: r.extra_branches || [],
```

In `src/data/branchCatalog.js`, change `productInBranch` so each branch's existing derived check is OR'd with `(product.extraBranches || []).includes(branch)`:

```js
export function productInBranch(product, branch) {
  if ((product.extraBranches || []).includes(branch)) return true;
  const isPomona = product.brandId === YARMAG_BRAND_ID;
  if (branch === "yarmag") return isPomona;
  if (branch === "up") return UP_CATEGORY_IDS.includes(product.categoryId) && !isPomona;
  return CUPPA_CATEGORY_IDS.includes(product.categoryId) || (UP_CATEGORY_IDS.includes(product.categoryId) && isPomona);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node scripts/test-branch-catalog.mjs`
Expected: PASS — both `console.log` lines print, no assertion errors.

- [ ] **Step 5: Commit**

```bash
git add src/api.js src/data/branchCatalog.js scripts/test-branch-catalog.mjs
git commit -m "feat: let extraBranches add a product to another storefront's listings"
```

---

### Task 3: Admin panel UI

**Files:**
- Modify: `public/admin-panel.html` (`productFormHtml`, `saveProduct`)
- Test: `scripts/test-admin-product-branches.mjs` (new)

**Interfaces:**
- Consumes: nothing from Tasks 1–2 directly (the admin panel is plain JS with no import of `src/`) — it writes the same `extra_branches` column name directly via `sb.from('products')`.
- Produces: the `row.extra_branches` field in the object passed to `sb.from('products').insert(...)`/`.update(...)` in `saveProduct()` — an array containing a subset of `'cuppa'`, `'up'`, `'yarmag'`.

- [ ] **Step 1: Write the failing test**

Create `scripts/test-admin-product-branches.mjs`, following the existing sandbox pattern in `scripts/test-admin-lid-options.mjs` (same slices, same `mount()` helper):

```js
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const html = await readFile('public/admin-panel.html', 'utf8');
const formCode = html.slice(html.indexOf('function productFormHtml('), html.indexOf('function confirmDeleteProduct('));
const dateCode = html.slice(html.indexOf('function toLocalDatetimeInput('), html.indexOf('async function checkAuth('));
const escapeCode = html.slice(html.indexOf('function escapeHtml('), html.indexOf('function formatMnDate('));
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setContent('<div id="form"></div><div id="modalFoot"><button class="btn-primary">Save</button></div>');
  await page.addScriptTag({ content: `
    if (typeof crypto.randomUUID !== 'function') { let _uid = 0; crypto.randomUUID = () => 'test-uuid-' + (_uid++); }
    let productImages = [], saved = [];
    let brands = [{ id: 1, name: 'Brand' }];
    const brandNameDatalist = () => '';
    async function resolveBrandId(name) { return name ? 1 : null; }
    const categoryOptions = () => '<option value="1">Category</option>';
    const subOptionsDatalist = () => '';
    const imagesSectionHtml = () => '';
    const toast = () => {}, closeModal = () => {}, loadAll = async () => {};
    const sb = { from: () => ({
      insert: row => ({ select: async () => { saved.push(row); return { data: [row], error: null }; } }),
      update: row => { saved.push(row); const query = { eq: () => query, is: () => query, select: async () => ({ data: [row], error: null }) }; return query; },
    }) };
    ${dateCode}
    ${escapeCode}
    ${formCode}
    function mount(product = {}) { document.getElementById('form').innerHTML = productFormHtml({ name: 'Test', unit_price: 500, ...product }); }
    mount();
  ` });

  assert.equal(await page.locator('#pf-branch-cuppa').count(), 1);
  assert.equal(await page.locator('#pf-branch-up').count(), 1);
  assert.equal(await page.locator('#pf-branch-yarmag').count(), 1);
  assert.equal(await page.locator('#pf-branch-cuppa').isChecked(), false, 'no checkbox is pre-checked for a new product');

  await page.locator('#pf-branch-up').check();
  await page.evaluate(() => saveProduct(null));
  assert.deepEqual(await page.evaluate(() => saved.at(-1).extra_branches), ['up']);
  console.log('PASS checking UP saves extra_branches: [\\'up\\']');

  await page.evaluate(() => mount({ extra_branches: ['up', 'yarmag'] }));
  assert.equal(await page.locator('#pf-branch-up').isChecked(), true, 'editing an existing product restores its previously saved extra branches');
  assert.equal(await page.locator('#pf-branch-yarmag').isChecked(), true);
  assert.equal(await page.locator('#pf-branch-cuppa').isChecked(), false);
  await page.locator('#pf-branch-up').uncheck();
  await page.locator('#pf-branch-yarmag').uncheck();
  await page.evaluate(() => saveProduct(10));
  assert.deepEqual(await page.evaluate(() => saved.at(-1).extra_branches), [], 'unchecking all boxes saves an empty array, not the stale value');
  console.log('PASS unchecking all extra-branch boxes clears extra_branches');

  assert.deepEqual(errors, []);
} finally { await browser.close(); }
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node scripts/test-admin-product-branches.mjs`
Expected: FAIL — `page.locator('#pf-branch-cuppa').count()` is `0`

- [ ] **Step 3: Implement**

In `public/admin-panel.html`, in `productFormHtml(p)`, directly after the `pf-extra-sub` field (the `Нэмэлт ангиллын төрөл` line) and before the `Гарал үүсэл` field, add:

```html
<div class="fg full">
  <label>Мөн харуулах дэлгүүр</label>
  <div style="display:flex;gap:16px;flex-wrap:wrap">
    ${[['cuppa', 'CUPPA'], ['up', 'UP'], ['yarmag', 'Яармаг']].map(([key, label]) => `
      <label style="display:flex;align-items:center;gap:8px;font-family:'Ubuntu',sans-serif;font-size:13px;color:var(--ink)">
        <input type="checkbox" id="pf-branch-${key}" ${(p.extra_branches || []).includes(key) ? 'checked' : ''}> ${label}
      </label>`).join('')}
  </div>
</div>
```

In `saveProduct(id)`, in the `row` object, directly after the `extra_subcategory: ...` line, add:

```js
extra_branches: ['cuppa', 'up', 'yarmag'].filter(b => document.getElementById('pf-branch-' + b).checked),
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node scripts/test-admin-product-branches.mjs`
Expected: PASS — both `console.log` lines print, no assertion errors, `errors` is empty.

- [ ] **Step 5: Commit**

```bash
git add public/admin-panel.html scripts/test-admin-product-branches.mjs
git commit -m "feat: let admin mark a product as also shown on another store"
```
