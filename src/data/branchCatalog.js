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

export function productInBranch(product, branch) {
  const isPomona = product.brandId === YARMAG_BRAND_ID;
  if (branch === "yarmag") return isPomona;
  if (branch === "up") return UP_CATEGORY_IDS.includes(product.categoryId) && !isPomona;
  return CUPPA_CATEGORY_IDS.includes(product.categoryId) || (UP_CATEGORY_IDS.includes(product.categoryId) && isPomona);
}

export function filterForBranch({ categories, products }, branch) {
  return {
    categories: categories.filter((c) => categoryInBranch(c.id, branch)),
    products: products.filter((p) => productInBranch(p, branch)),
  };
}
