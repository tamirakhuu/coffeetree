

export function slugify(str) {
  return (str || "").toString().trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export const BRANCH_ROOTS = { cuppa: "/", up: "/up", yarmag: "/yarmag" };
export const BRANCH_LABELS = { cuppa: "CUPPA", up: "UP", yarmag: "Яармаг" };
export const BRANCH_OPTIONS = [
  { branch: "cuppa", label: "CUPPA" },
  { branch: "up", label: "UP" },
  { branch: "yarmag", label: "CUPPA Яармаг" },
];

export function branchFromPath(pathname) {
  if (pathname === "/up" || pathname.startsWith("/up/")) return "up";
  if (pathname === "/yarmag" || pathname.startsWith("/yarmag/")) return "yarmag";
  return "cuppa";
}

function stripBranchPrefix(pathname) {
  const branch = branchFromPath(pathname);
  if (branch === "cuppa") return pathname;
  const rest = pathname.slice(BRANCH_ROOTS[branch].length);
  return rest === "" ? "/" : rest;
}

export function viewFromLocation(pathname, search) {
  const inner = stripBranchPrefix(pathname);
  const params = new URLSearchParams(search);
  let m;
  if ((m = inner.match(/^\/category\/(\d+)\/?$/))) return { name: "category", categoryId: Number(m[1]) };
  if ((m = inner.match(/^\/brand\/([^/]+)\/?$/))) return { name: "brand", brandSlug: m[1] };
  if ((m = inner.match(/^\/product\/(\d+)\/?$/))) return { name: "product", productId: Number(m[1]) };
  if (inner === "/bestseller") return { name: "bestseller" };
  if (inner === "/new") return { name: "new" };
  if (inner === "/training") return { name: "training" };
  if (inner === "/discount") return { name: "discounts" };
  if (inner === "/order-status") return { name: "order-status" };
  if (inner === "/training-status") return { name: "training-status" };
  if (inner === "/checkout") return { name: "checkout" };
  if (inner === "/wishlist") return { name: "wishlist" };
  if (inner === "/about") return { name: "about" };
  if (inner === "/search") return { name: "search", query: params.get("q") || "" };
  if (inner === "/payment") return { name: "payment" };
  if (inner === "/confirmation") return { name: "confirmation" };
  if (inner === "/" || inner === "/index.html") return { name: "home" };
  return { name: "not-found" };
}

export function pathForView(view, brands = [], branch = "cuppa") {
  const inner = (() => {
    switch (view?.name) {
      case "category": return `/category/${view.categoryId}${view.sub != null ? `?sub=${encodeURIComponent(view.sub)}` : ''}`;
      case "brand": {
        const brand = brands.find((b) => b.id === view.brandId);
        return `/brand/${slugify(brand?.name || "")}${view.categoryId != null ? `?category=${view.categoryId}&sub=${encodeURIComponent(view.sub || '')}` : ''}`;
      }
      case "product": return `/product/${view.productId}`;
      case "bestseller": return "/bestseller";
      case "new": return "/new";
      case "training": return "/training";
      case "discounts": return "/discount";
      case "order-status": return "/order-status";
      case "training-status": return "/training-status";
      case "checkout": return "/checkout";
      case "wishlist": return "/wishlist";
      case "about": return "/about";
      case "search": return view.query ? `/search?q=${encodeURIComponent(view.query)}` : "/search";
      case "payment": return "/payment";
      case "confirmation": return "/confirmation";
      default: return "/";
    }
  })();
  return inner === "/" ? (BRANCH_ROOTS[branch] || "/") : (branch === "cuppa" ? inner : BRANCH_ROOTS[branch] + inner);
}
