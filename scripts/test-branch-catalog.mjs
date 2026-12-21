import assert from 'node:assert/strict';
import { CUPPA_CATEGORY_IDS, UP_CATEGORY_IDS, YARMAG_CATEGORY_IDS, YARMAG_BRAND_ID, productInBranch, categoryInBranch, categoryVisibleInBranch, filterForBranch, displayCategoryForBranch } from '../src/data/branchCatalog.js';
import { shapeProduct } from '../src/api.js';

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

// categoryInBranch: Яармаг (Pomona) only browses the categories it actually stocks —
// Кофе, Сироп, Соус, Нунтаг, Smoothie/Base, Ade/Pulp.
assert.equal(categoryInBranch(1, 'cuppa'), true);
assert.equal(categoryInBranch(1, 'up'), false);
assert.equal(categoryInBranch(1, 'yarmag'), true);
assert.equal(categoryInBranch(9, 'up'), true);
assert.deepEqual(YARMAG_CATEGORY_IDS.map(id => categoryInBranch(id, 'yarmag')), YARMAG_CATEGORY_IDS.map(() => true));
assert.equal(categoryInBranch(23, 'yarmag'), false); // Цэцэг, Жимс: not stocked by Pomona
assert.equal(categoryInBranch(19, 'yarmag'), false); // Нэг удаагийн хэрэгсэл: not stocked by Pomona

// filterForBranch shallow-filters both arrays together.
const scoped = filterForBranch({
  categories: [{ id: 1, name: 'Кофе' }, { id: 9, name: 'Цай/Цайны хэрэгсэл' }],
  products: [coffee, upKettle, saucePump],
}, 'up');
assert.deepEqual(scoped.categories.map(c => c.id), [9]);
assert.deepEqual(scoped.products, [upKettle]);

// displayCategoryForBranch: Яармаг-specific tile name/subcategory trims (cuppa/up are untouched).
const coffeeCat = { id: 1, name: 'Кофе', sub: ['Шош', 'Нунтагласан'] };
assert.deepEqual(displayCategoryForBranch(coffeeCat, 'cuppa'), coffeeCat);
assert.deepEqual(displayCategoryForBranch(coffeeCat, 'yarmag'), { ...coffeeCat, directLink: true });

const syrupCat = { id: 3, name: 'Сироп', sub: ['Ваниль', 'Сахаргүй сироп', 'Карамель'] };
assert.deepEqual(displayCategoryForBranch(syrupCat, 'yarmag').sub, ['Ваниль', 'Карамель']);

const sauceCat = { id: 4, name: 'Соус', sub: ['Шоколад'] };
assert.deepEqual(displayCategoryForBranch(sauceCat, 'yarmag'), sauceCat);

const powderCat = { id: 5, name: 'Нунтаг', sub: ['Матча'] };
assert.deepEqual(displayCategoryForBranch(powderCat, 'yarmag'), powderCat);

const smoothieCat = { id: 8, name: 'Smoothie / Base', sub: ['Base'] };
const smoothieYarmag = displayCategoryForBranch(smoothieCat, 'yarmag');
assert.equal(smoothieYarmag.name, 'Smoothie');
assert.deepEqual(smoothieYarmag.sub, []);

const adePulpCat = { id: 21, name: 'Ade / Pulp', sub: ['Ade', 'Pulp'] };
const adePulpYarmag = displayCategoryForBranch(adePulpCat, 'yarmag');
assert.equal(adePulpYarmag.name, 'Pulp');
assert.deepEqual(adePulpYarmag.sub, ['Pulp']);

console.log('PASS branchCatalog filtering rules');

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

// categoryVisibleInBranch: a Pomona product overflowing into CUPPA from a UP-only category (6 = Бариста
// хэрэгсэл) must pull that category into CUPPA's nav too, even though it's not in CUPPA_CATEGORY_IDS.
const pomonaCleaner = { categoryId: 6, brandId: YARMAG_BRAND_ID };
assert.equal(categoryVisibleInBranch(6, 'cuppa', [pomonaCleaner]), true, 'a category must become visible in a branch once a product overflows into it there');
assert.equal(categoryInBranch(6, 'cuppa'), false, 'the static category list itself must stay unchanged');

// With no such product present, the category must stay invisible there (matches the static-only result).
assert.equal(categoryVisibleInBranch(6, 'cuppa', [upKettle]), false);

// extraBranches must NOT pull a category along with it — only natural (category/brand) membership does.
// This preserves cross-listing's original guarantee: an admin cross-listing a product into another branch
// must not also inject its origin category into that branch's navigation.
const crossListedOnly = { categoryId: 1, brandId: 9, extraBranches: ['up'] };
assert.equal(categoryVisibleInBranch(1, 'up', [crossListedOnly]), false, 'extraBranches-only membership must not make the product\'s category visible in the target branch');

// Full integration: filterForBranch must include the overflow category in its categories result.
const scopedWithOverflowCategory = filterForBranch({
  categories: [{ id: 1, name: 'Кофе' }, { id: 6, name: 'Бариста хэрэгсэл' }, { id: 9, name: 'Цай/Цайны хэрэгсэл' }],
  products: [coffee, upKettle, pomonaCleaner],
}, 'cuppa');
assert.deepEqual(scopedWithOverflowCategory.categories.map(c => c.id).sort(), [1, 6], 'CUPPA category nav must include a category only reachable via Pomona overflow');

console.log('PASS categoryVisibleInBranch adds overflow categories to branch nav without extraBranches leaking category membership');

// filterForBranch must strip an overflow-only category's full static sub list (the UP store's whole
// taxonomy for it) down to nothing, so only the branch-visible product's own subcategory shows through.
const baristaCategory = { id: 6, name: 'Бариста хэрэгсэл', sub: ['Portafilter', 'Tamper/Tamper matte', 'Цэвэрлэгээ', 'Shot glass'] };
const pomonaCleanerWithSub = { ...pomonaCleaner, sub: 'Цэвэрлэгээ' };
const scopedOverflow = filterForBranch({ categories: [baristaCategory], products: [pomonaCleanerWithSub] }, 'cuppa');
assert.deepEqual(scopedOverflow.categories[0].sub, [], 'an overflow-only category must not carry over the other branch\'s full subcategory list');

// A natively-present category keeps its full configured sub list untouched.
const scopedNative = filterForBranch({ categories: [{ id: 1, name: 'Кофе', sub: ['Шош', 'Нунтагласан'] }], products: [coffee] }, 'cuppa');
assert.deepEqual(scopedNative.categories[0].sub, ['Шош', 'Нунтагласан'], 'a native category\'s configured sub list must stay as-is');

console.log('PASS filterForBranch strips an overflow category\'s sub list to what\'s actually branch-visible');
