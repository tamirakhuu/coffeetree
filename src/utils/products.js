

export const COFFEE_SIZES = { size_1kg: '1кг', size_250g: '250гр' };
export const POWDER_SIZES = { powder_l: 'L', powder_m: 'M', powder_s: 'S' };
// Colour variants reuse powder_sizes; this order is also the order of the product's photos.
const CUP_COLORS = ['ногоон', 'бор', 'цагаан', 'хар'];
export const colorRank = (label) => CUP_COLORS.indexOf((label || '').trim().toLowerCase().split(' ')[0]);
export const hasColorOptions = (product) =>
  !!product.hasPowderSizes && product.sizeKeys.every((key) => colorRank(product[key].label) >= 0);
export const LID_OPTIONS_BY_SUB = {
  "Халуун ундааны аяга": ["Хар", "Цагаан"],
  "Хүйтэн ундааны аяга": ["Хавтгай", "Бөмбгөр"],
};
export const lidChoicesFor = (product) =>
  (LID_OPTIONS_BY_SUB[product.sub] || []).filter((label) => product.lidOptions?.[label] !== false);
export const inCategory = (p, id) => p.categoryId === id || p.extraCategoryId === id;
export const categorySubs = (p, id) => [p.categoryId === id ? p.sub : null, p.extraCategoryId === id ? p.extraSub : null].filter(Boolean).map(s => s.trim());
export function freePumpProducts(cart, products, brands, categories) {
  return [...new Set(cart.filter(item => item.qty > 0 && products.some(p => p.id === item.productId && hasFreeSyrupPump(p, brands, categories))).map(item => item.productId))];
}
export const hasFreeSyrupPump = (product, brands, categories) =>
  brands.find(b => b.id === product.brandId)?.name?.trim().toLowerCase() === 'taco' &&
  categories.find(c => c.id === product.categoryId)?.name?.trim().toLowerCase() === 'сироп';
export const availableOptionTypes = (product) =>
  product ? (product.hasPowderSizes ? product.sizeKeys || Object.keys(POWDER_SIZES) : product.hasCoffeeSizes ? Object.keys(COFFEE_SIZES) : ["unit", "box"])
    .filter((t) => (product[t]?.price || 0) > 0) : [];

export const displayPrice = (product) => {
  const t = availableOptionTypes(product)[0];
  return t ? product[t].price : 0;
};

const nameCollator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
export const compareProductNames = (a, b) => nameCollator.compare((a.name || '').trim(), (b.name || '').trim());

export function prioritizeTaggedProducts(products, now = Date.now()) {
  const featured = p => p.tag === 'бестселлэр' || p.tag === 'шинэ' ||
    (p.tag === 'хямдралтай' && (!p.discountEndsAt || new Date(p.discountEndsAt).getTime() > now));
  return [...products].sort((a, b) => Number(featured(b)) - Number(featured(a)));
}

export function groupProductsByBrand(products, brands) {
  const ranks = new Map(brands.map((brand, index) => [brand.id, index]));
  for (const product of products) {
    if (!ranks.has(product.brandId)) ranks.set(product.brandId, ranks.size);
  }
  return [...products].sort((a, b) =>
    ranks.get(a.brandId) - ranks.get(b.brandId) || compareProductNames(a, b)
  );
}
