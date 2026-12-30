import { supabase } from "./supabaseClient.js";
import { compareProductNames, COFFEE_SIZES, POWDER_SIZES, availableOptionTypes, colorRank } from "./utils/products.js";

export const DELIVERY_FEE = 15000;
export const FREE_DELIVERY_THRESHOLD = 500000;

export function revertExpiredDiscount(p) {
  const expired = p.tag === "хямдралтай" && p.discountEndsAt &&
    new Date(p.discountEndsAt).getTime() <= Date.now();
  if (!expired) return p;
  return {
    ...p,
    tag: null,
    discountEndsAt: null,
    ...Object.fromEntries(Object.keys(COFFEE_SIZES).filter(key => p[key]).map(key => [key,
      { ...p[key], price: p[key].originalPrice || p[key].price, originalPrice: null }])),
    unit: { ...p.unit, price: p.unit.originalPrice || p.unit.price, originalPrice: null },
    box: { ...p.box, price: p.box.originalPrice || p.box.price, originalPrice: null },
  };
}

export function shapeProduct(r) {
  return revertExpiredDiscount({
    hasPowderSizes: !!r.powder_sizes,
    sizeKeys: Object.keys(r.powder_sizes || {}).sort((a, b) => {
      const ra = colorRank(r.powder_sizes[a].label), rb = colorRank(r.powder_sizes[b].label);
      // jsonb does not preserve object key insertion order, so non-colour variants need their own
      // explicit admin-assigned `order` field; colour variants keep the existing name-based order.
      return ra >= 0 && rb >= 0 ? ra - rb : (r.powder_sizes[a].order ?? 0) - (r.powder_sizes[b].order ?? 0);
    }),
    ...Object.fromEntries(Object.entries(r.powder_sizes || {}).map(([key, value]) => [key, {
      label: value.label || POWDER_SIZES[key], price: Number(r.powder_sizes[key].price), stock: Number(r.powder_sizes[key].stock),
      bulkQty: Number(r.powder_sizes[key].bulk_qty), bulkUnitPrice: Number(r.powder_sizes[key].bulk_price),
      image: value.image || null,
    }])),
    hasCoffeeSizes: !!r.coffee_sizes,
    ...Object.fromEntries(Object.entries(COFFEE_SIZES).filter(([key]) => r.coffee_sizes?.[key]).map(([key, label]) => [key, {
      label, price: Number(r.coffee_sizes[key].price), stock: Number(r.coffee_sizes[key].stock),
      originalPrice: r.coffee_sizes[key].original_price == null ? null : Number(r.coffee_sizes[key].original_price),
    }])),
    id: r.id, name: r.name, brandId: r.brand_id, categoryId: r.category_id, sub: r.subcategory,
    origin: r.origin, size: r.size || null, tag: r.tag, color: r.color, desc: r.description, images: r.images || [],
    shelfLife: r.shelf_life || null,
    lidOptions: r.lid_options || null,
    extraCategoryId: r.extra_category_id || null, extraSub: r.extra_subcategory || '',
    extraBranches: r.extra_branches || [],
    branchExclusive: !!r.branch_exclusive,
    createdAt: r.created_at || null,
    discountEndsAt: r.discount_ends_at || null,
    unit: { label: r.unit_label, price: r.unit_price, originalPrice: r.unit_original_price, stock: r.web_unit_stock },
    box: { label: r.box_label, price: r.box_price, originalPrice: r.box_original_price, perBox: r.box_per_box, stock: r.web_box_stock },
    bulkQty: r.bulk_qty || null,
    bulkUnitPrice: r.bulk_unit_price == null ? null : Number(r.bulk_unit_price),
  });
}

export function getBulkUnitPrice(product) {
  if (product.bulkUnitPrice > 0) return product.bulkUnitPrice;
  if (product.box?.price > 0 && product.box?.perBox > 0) return product.box.price / product.box.perBox;
  return null;
}
export function computeLineTotal(product, optionType, qty) {
  if (product.hasPowderSizes && availableOptionTypes(product).includes(optionType)) {
    const option = product[optionType];
    return Math.round((option.bulkQty > 0 && option.bulkUnitPrice > 0 && qty >= option.bulkQty ? option.bulkUnitPrice : option.price) * qty);
  }
  if (optionType === "unit") {
    const boxQty = product.bulkQty;
    const bulkUnitPrice = getBulkUnitPrice(product);
    if (boxQty > 0 && bulkUnitPrice > 0 && qty >= boxQty) {
      return Math.round(bulkUnitPrice * qty);
    }
  }
  return (product[optionType]?.price || 0) * qty;
}

export async function fetchBootstrap() {
  const [{ data: categories, error: ce }, { data: subcategories, error: se },
         { data: brands, error: be }, { data: products, error: pe }] = await Promise.all([
    supabase.from("categories").select("*").order("id"),
    supabase.from("subcategories").select("*"),
    supabase.from("brands").select("*"),
    supabase.from("products").select("*").order("id", { ascending: false }),
  ]);
  const err = ce || se || be || pe;
  if (err) throw new Error(err.message);

  const cats = categories.map((c) => ({
    id: c.id, name: c.name, icon: c.icon, tileImage: c.tile_image,
    sub: subcategories.filter((s) => s.category_id === c.id).map((s) => s.name),
  }));
  const BRAND_ORDER_PRIORITY = ["pomona", "bevercity", "naturetea", "taco", "daeho"];
  const brandPriority = (name) => BRAND_ORDER_PRIORITY.indexOf(name.toLowerCase().replace(/\s+/g, ""));
  const sortedBrands = [...brands].sort((a, b) => {
    const pa = brandPriority(a.name), pb = brandPriority(b.name);
    if (pa !== -1 || pb !== -1) return (pa === -1 ? 999 : pa) - (pb === -1 ? 999 : pb);
    return a.name.localeCompare(b.name);
  });
  return { categories: cats, brands: sortedBrands, products: products.map(shapeProduct).sort(compareProductNames) };
}

export async function submitOrder({ form, cart, products, requestId, branch }) {
  const validItems = cart
    .map((item) => ({ item, product: products.find((x) => x.id === item.productId) }))
    .filter(({ product }) => product);
  if (!validItems.length) throw new Error("Сагс хоосон байна.");
  if (validItems.some(({ item, product }) => !availableOptionTypes(product).includes(item.optionType))) {
    throw new Error("Барааны хэмжээ өөрчлөгдсөн байна. Сагснаас устгаад хэмжээг дахин сонгоно уу.");
  }

  const isDelivery = form.deliveryMethod === "delivery";
  const { data, error } = await supabase.rpc("submit_order", {
    p_customer_name: form.name,
    p_phone: form.phone,
    p_address: isDelivery ? form.address : null,
    p_receipt_type: form.receiptType || "individual",
    p_register_number: form.receiptType === "company" ? form.registerNumber : null,
    p_delivery_method: isDelivery ? "delivery" : "pickup",
    p_items: validItems.map(({ item }) => ({
      product_id: item.productId, option_type: item.optionType, qty: item.qty, note: item.note || null,
    })),
    p_request_id: requestId,
    p_district: isDelivery ? form.district || null : null,
    p_khoroo: isDelivery && form.district && form.district !== "Орон нутаг" ? form.khoroo || null : null,
    p_location_lat: isDelivery ? form.location?.lat ?? null : null,
    p_location_lng: isDelivery ? form.location?.lng ?? null : null,
    p_branch: branch,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function lookupOrdersByPhone({ phone }) {
  const { data, error } = await supabase.rpc("lookup_orders_by_phone", {
    p_phone: phone.trim(),
  });
  if (error) throw new Error(error.message);
  return data || [];
}

export async function registerTraining({ name, phone, trainingDate, trainingType, requestId }) {
  const { data, error } = await supabase.rpc("register_scheduled_training", {
    p_name: name.trim(),
    p_phone: phone.trim(),
    p_training_date: trainingDate,
    p_request_id: requestId,
    p_training_type: trainingType,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function lookupTrainingByPhone({ phone }) {
  const { data, error } = await supabase.rpc("lookup_training_by_phone", {
    p_phone: phone.trim(),
  });
  if (error) throw new Error(error.message);
  return data || [];
}

export async function createQpayInvoice({ orderNumber, registrationId, phone, description, kind }) {
  const { data, error } = await supabase.functions.invoke("qpay-create-invoice", {
    body: { orderNumber, registrationId, phone, description, kind },
  });
  if (error) throw new Error(error.message || "QPay нэхэмжлэл үүсгэхэд алдаа гарлаа");
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function checkQpayPayment({ invoiceId, orderNumber, registrationId, kind }) {
  const { data, error } = await supabase.functions.invoke("qpay-check-payment", {
    body: { invoiceId, orderNumber, registrationId, kind },
  });
  if (error) throw new Error(error.message || "Төлбөр шалгахад алдаа гарлаа");
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function getTrainingSlots(trainingType) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ulaanbaatar' }).format(new Date());
  const { data, error } = await supabase.from('training_sessions')
    .select('training_date,remaining_seats').eq('is_active', true).eq('training_type', trainingType).gte('training_date', today).order('training_date');
  if (error) throw new Error(error.message);
  return data || [];
}
