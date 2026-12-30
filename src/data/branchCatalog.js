export const CUPPA_CATEGORY_IDS = [1, 3, 4, 5, 8, 21, 23, 19];
export const UP_CATEGORY_IDS = [9, 6, 24, 25];
export const YARMAG_CATEGORY_IDS = [1, 3, 4, 5, 8, 21];
export const YARMAG_BRAND_ID = 1;

export function categoryInBranch(categoryId, branch) {
  if (branch === "up") return UP_CATEGORY_IDS.includes(categoryId);
  if (branch === "cuppa") return CUPPA_CATEGORY_IDS.includes(categoryId);
  if (branch === "yarmag") return YARMAG_CATEGORY_IDS.includes(categoryId);
  return false;
}

function naturallyInBranch(product, branch) {
  const isPomona = product.brandId === YARMAG_BRAND_ID;
  if (branch === "yarmag") return isPomona;
  if (branch === "up") return UP_CATEGORY_IDS.includes(product.categoryId) && !isPomona;
  return CUPPA_CATEGORY_IDS.includes(product.categoryId) || (UP_CATEGORY_IDS.includes(product.categoryId) && isPomona);
}

export function productInBranch(product, branch) {
  if ((product.extraBranches || []).includes(branch)) return true;
  if (product.branchExclusive) return false;
  return naturallyInBranch(product, branch);
}

export const homeBranchOf = (product) => ["cuppa", "up", "yarmag"].find((b) => productInBranch(product, b));

// A cross-listed product's own category must not pull that category into the target branch's
// navigation just because the product is extra-branched there — only a naturally-derived
// (category/brand overflow) product does that, or a product explicitly given this as its extraCategoryId.
export function categoryVisibleInBranch(categoryId, branch, products) {
  return categoryInBranch(categoryId, branch)
    || products.some((p) => p.categoryId === categoryId && naturallyInBranch(p, branch) && !p.branchExclusive)
    || products.some((p) => p.extraCategoryId === categoryId && productInBranch(p, branch));
}

export function filterForBranch({ categories, products }, branch) {
  return {
    categories: categories
      .filter((c) => categoryVisibleInBranch(c.id, branch, products))
      .map((c) => (categoryInBranch(c.id, branch) ? c : { ...c, sub: [] })),
    products: products.filter((p) => productInBranch(p, branch)),
  };
}

const YARMAG_CATEGORY_DISPLAY = {
  1: { directLink: true }, // Кофе: no subcategory drill-down, tap goes straight into the category
  3: { excludeSub: ["Сахаргүй сироп"] },
  8: { name: "Smoothie", excludeSub: ["base"] },
  21: { name: "Pulp", excludeSub: ["Ade"] },
};

const normalizeSub = (s) => (s || "").trim().toLowerCase();

export function displayCategoryForBranch(category, branch) {
  const override = branch === "yarmag" ? YARMAG_CATEGORY_DISPLAY[category.id] : null;
  if (!override) return category;
  return {
    ...category,
    ...(override.name ? { name: override.name } : null),
    ...(override.excludeSub
      ? { sub: (category.sub || []).filter((s) => !override.excludeSub.some((ex) => normalizeSub(ex) === normalizeSub(s))) }
      : null),
    ...(override.directLink ? { directLink: true } : null),
  };
}
