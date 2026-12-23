# Product Extra Branches — Design

**Intent:** Let admin mark a product as also visible on another storefront
("branch": `cuppa`, `up`, `yarmag`) beyond the one it's naturally assigned to
via category/brand. Motivating example: a barista product that lives under a
CUPPA category should also be shown on the UP storefront.

**Why:** Today a product's branch membership is fully derived
(`productInBranch` in `src/data/branchCatalog.js`) from `category_id` (for
`cuppa`/`up`) or `brand_id` (for `yarmag`, via the Pomona brand check). CUPPA's
and UP's category-id sets don't overlap, so there is no existing way to make
a CUPPA-categorized product also appear on UP without reassigning its
category (which would break its natural category placement). The admin panel
has no concept of "branch" at all today — only categories and brands.

## Goals

- Admin can, per product, pick zero or more extra branches it should also
  show on, independent of its naturally-derived branch(es).
- Reuse the existing derivation rules unchanged; extra branches are
  additive (OR'd in), never a replacement.

## Non-goals / anti-goals

- Not touching the physical-store warehouse-transfer system
  (`store_staff`, `store_requests`, `store_quick_products` — "Саруул зах" /
  "Яармаг" as physical retail locations). That's a different "store" concept
  entirely and is out of scope.
- Not requiring the admin to also assign a category valid in the target
  branch. A cross-listed product shows on that branch's Home/New/Search/Brand
  pages; it will NOT automatically appear on a category page there (category
  pages filter by `category_id`/`extra_category_id`). If full category-page
  presence is also wanted, the admin can additionally use the existing
  "Нэмэлт ангилал" (extra category) field — the two mechanisms are
  orthogonal and compose.

## Approach

Single approach, agreed with the user — no alternatives considered, since
the existing "extra category" field already establishes the pattern to
mirror, just one level up (branch instead of category):

1. **Schema:** `products.extra_branches text[] not null default '{}'`,
   constrained to only contain `'cuppa'`, `'up'`, `'yarmag'`. Added inline in
   `supabase-schema.sql`'s `products` table definition, and via
   `alter table ... add column if not exists` + a `check` constraint in
   `supabase/run-all-updates.sql` (idempotent, run twice without erroring).
2. **Branch derivation:** `productInBranch(product, branch)` in
   `src/data/branchCatalog.js` becomes: naturally-derived membership (today's
   logic, unchanged) OR `branch` is in `product.extraBranches`.
3. **API mapping:** `shapeProduct()` in `src/api.js` gains
   `extraBranches: r.extra_branches || []`.
4. **Admin UI:** the product edit form (`public/admin-panel.html`) gains a
   field "Мөн харуулах дэлгүүр" with three checkboxes (CUPPA / UP / Яармаг).
   Checked values are written to `extra_branches` on save. Checking the
   branch a product is already naturally in is harmless (OR logic — no
   dedup needed for correctness, dedup not necessary for a 3-element set).

## What's left to the builder

- Exact checkbox markup/placement in the product edit form, following the
  existing "Нэмэлт ангилал" field's style directly above/below it.
- Exact constraint syntax (`check (extra_branches <@ array['cuppa','up','yarmag']::text[])`
  or equivalent) — any form that rejects invalid branch keys is fine.
- Test coverage: a SQL-level test for the column/constraint (PGlite harness,
  `scripts/test-coffee-sql.mjs` or a sibling), a unit test for
  `productInBranch` with `extraBranches` set, and an admin-panel test
  (Playwright, following `scripts/test-admin-training.mjs`'s pattern) for the
  new checkboxes round-tripping to `extra_branches` on save.
