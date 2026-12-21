import assert from 'node:assert/strict';
import { CUPPA_CATEGORY_IDS, UP_CATEGORY_IDS, YARMAG_CATEGORY_IDS, YARMAG_BRAND_ID, productInBranch, categoryInBranch, filterForBranch, displayCategoryForBranch } from '../src/data/branchCatalog.js';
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
