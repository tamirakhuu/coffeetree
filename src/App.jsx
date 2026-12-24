import React, { useState, useEffect, useMemo, useRef, Suspense } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { fetchBootstrap, submitOrder, computeLineTotal, revertExpiredDiscount, createQpayInvoice } from "./api.js";
import { supabase } from "./supabaseClient.js";
import { T, primaryBtn, applyBranchPalette } from "./theme.js";
import { slugify, viewFromLocation, pathForView, branchFromPath, BRANCH_ROOTS, BRANCH_OPTIONS } from "./routing.js";
import { filterForBranch, categoryVisibleInBranch } from "./data/branchCatalog.js";
import { DataContext } from "./context/DataContext.jsx";
import { Toast } from "./components/Toast.jsx";
import { ScrollToTopButton } from "./components/ScrollToTopButton.jsx";
import { Header } from "./components/Header.jsx";
import { availableOptionTypes, freePumpProducts, lidChoicesFor } from "./utils/products.js";
import { CartDrawer } from "./components/CartDrawer.jsx";
import { Footer } from "./components/Footer.jsx";
import { lazyPage, PageLoading } from "./components/LazyPage.jsx";
import { applyProductChange } from "./utils/productRealtime.js";

const SearchPage = lazyPage(() => import("./pages/SearchPage.jsx"));
const CategoryPage = lazyPage(() => import("./pages/CategoryPage.jsx"));
const BrandPage = lazyPage(() => import("./pages/BrandPage.jsx"));
const ProductDetail = lazyPage(() => import("./pages/ProductDetail.jsx"));
const Home = lazyPage(() => import("./pages/Home.jsx"));
const Checkout = lazyPage(() => import("./pages/Checkout.jsx"));
const QpayPayment = lazyPage(() => import("./pages/QpayPayment.jsx"));
const Confirmation = lazyPage(() => import("./pages/Confirmation.jsx"));
const OrderTrackingPage = lazyPage(() => import("./pages/OrderTrackingPage.jsx"));
const WishlistPage = lazyPage(() => import("./pages/WishlistPage.jsx"));
const TrainingPage = lazyPage(() => import("./pages/TrainingPage.jsx"));
const TrainingStatusPage = lazyPage(() => import("./pages/TrainingStatusPage.jsx"));
const AboutPage = lazyPage(() => import("./pages/AboutPage.jsx"));
const BestsellerPage = lazyPage(() => import("./pages/BestsellerPage.jsx"));
const NewProductsPage = lazyPage(() => import("./pages/NewProductsPage.jsx"));
const DiscountsPage = lazyPage(() => import("./pages/DiscountsPage.jsx"));
const BranchSelect = lazyPage(() => import("./pages/BranchSelect.jsx"));

// Vercel дээр VITE_SITE_CLOSED=true тохируулаад Redeploy хийхэд бүх хуудас энэ мэдэгдлээр солигдоно; git push шаардахгүй.
const SITE_CLOSED = import.meta.env.VITE_SITE_CLOSED === "true";

export default function App() {
  const [data, setData] = useState({ categories: [], brands: [], products: [] });
  const [dataStatus, setDataStatus] = useState("loading");
  const location = useLocation();
  const navigate = useNavigate();
  const view = viewFromLocation(location.pathname, location.search);
  const branch = branchFromPath(location.pathname);
  applyBranchPalette(branch);
  const setView = (v) => navigate(pathForView(v, data.brands, branch));
  const scopedData = useMemo(() => ({
    ...data,
    ...filterForBranch(data, branch),
    allProducts: data.products,
    allCategories: data.categories,
  }), [data, branch]);
  const cartKey = (b) => b === "cuppa" ? "cuppa:cart:guest" : `cuppa:cart:guest:${b}`;
  const wishlistKey = (b) => b === "cuppa" ? "cuppa:wishlist:guest" : `cuppa:wishlist:guest:${b}`;
  const loadJSON = (key) => {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : []; } catch (e) { return []; }
  };
  const [cart, setCart] = useState(() => loadJSON(cartKey(branch)));
  const [wishlist, setWishlist] = useState(() => loadJSON(wishlistKey(branch)));
  const categoryRedirectTarget = view.name === "category" && !categoryVisibleInBranch(view.categoryId, branch, data.products)
    ? (categoryVisibleInBranch(view.categoryId, "cuppa", data.products) ? "cuppa" : categoryVisibleInBranch(view.categoryId, "up", data.products) ? "up" : null)
    : null;
  useEffect(() => {
    if (categoryRedirectTarget) {
      navigate(pathForView({ name: "category", categoryId: view.categoryId }, data.brands, categoryRedirectTarget), { replace: true });
    }
  }, [categoryRedirectTarget, view.categoryId, data.brands]);
  const prevBranchRef = useRef(branch);
  useEffect(() => {
    if (prevBranchRef.current !== branch) {
      setCart(loadJSON(cartKey(branch)));
      setWishlist(loadJSON(wishlistKey(branch)));
      prevBranchRef.current = branch;
    }
  }, [branch]);
  const [cartOpen, setCartOpen] = useState(false);
  const [qpayInvoice, setQpayInvoice] = useState(null);
  const [orderTotal, setOrderTotal] = useState(0);
  const [brandFilter, setBrandFilter] = useState([]);
  const [subFilter, setSubFilter] = useState(null);
  const [sortBy, setSortBy] = useState("default");
  const [toast, setToast] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [branchChosen, setBranchChosen] = useState(() => !!localStorage.getItem("cuppa:branch:chosen"));
  const handleSwitchBranch = (target) => {
    if (target === branch) return;
    localStorage.setItem("cuppa:branch:chosen", target);
    setBranchChosen(true);
    navigate(BRANCH_ROOTS[target]);
    flash(`${BRANCH_OPTIONS.find((o) => o.branch === target)?.label} дэлгүүр рүү шилжлээ`);
  };

  const MIN_LOADING_MS = 1500;
  const pendingLoads = useRef(new Set());
  const loadVersion = useRef(0);
  const loadData = async (background = false) => {
    const version = ++loadVersion.current;
    const changes = [];
    pendingLoads.current.add(changes);
    const startedAt = Date.now();
    try {
      const d = await fetchBootstrap();
      const elapsed = Date.now() - startedAt;
      if (!background && elapsed < MIN_LOADING_MS) await new Promise((r) => setTimeout(r, MIN_LOADING_MS - elapsed));
      if (version !== loadVersion.current) return;
      d.products = changes.reduce(applyProductChange, d.products);
      setData(d);
      setDataStatus("ready");
    } catch (e) {
      if (version === loadVersion.current) {
        setDataStatus(current => background && current === "ready" ? current : "error");
      }
    } finally {
      pendingLoads.current.delete(changes);
    }
  };

  useEffect(() => { loadData(); }, []);
  useEffect(() => {
    let resubscribed = false;
    const channel = supabase.channel("products-stock")
      .on("postgres_changes", { event: "*", schema: "public", table: "products" }, (payload) => {
        pendingLoads.current.forEach(changes => changes.push(payload));
        setData((prev) => ({
          ...prev,
          products: applyProductChange(prev.products, payload),
        }));
      })
      .subscribe((status, err) => {
        // The channel always reports SUBSCRIBED once right after mount; only a later
        // SUBSCRIBED (after a drop) means we may have missed changes and need a refetch.
        if (status === "SUBSCRIBED") {
          if (resubscribed) loadData(true);
          resubscribed = true;
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          console.error("Realtime холболт амжилтгүй боллоо:", status, err);
        }
      });
    const refreshVisible = () => { if (!document.hidden) loadData(true); };
    document.addEventListener("visibilitychange", refreshVisible);
    window.addEventListener("online", refreshVisible);
    // Screen lock / display sleep does not always flip document.hidden, so visibilitychange
    // can miss long idle periods (e.g. overnight). Poll periodically as a fallback.
    const poll = setInterval(refreshVisible, 5 * 60 * 1000);
    return () => {
      ++loadVersion.current;
      document.removeEventListener("visibilitychange", refreshVisible);
      window.removeEventListener("online", refreshVisible);
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const checkExpired = () => {
      setData((prev) => {
        const next = prev.products.map(revertExpiredDiscount);
        return next.some((p, i) => p !== prev.products[i]) ? { ...prev, products: next } : prev;
      });
    };
    const t = setInterval(checkExpired, 5000);
    document.addEventListener("visibilitychange", checkExpired);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", checkExpired);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(cartKey(branch), JSON.stringify(cart));
  }, [cart, branch]);
  useEffect(() => {
    localStorage.setItem(wishlistKey(branch), JSON.stringify(wishlist));
  }, [wishlist, branch]);
  useEffect(() => {
    setBrandFilter(view.brandId ? [view.brandId] : []);
    setSubFilter(null);
    setSortBy("default");
  }, [view.categoryId, view.brandId]);

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(""), 2000); };

  const addToCart = (product, optionType, qty, note) => {
    if (!availableOptionTypes(product).includes(optionType) || !(product[optionType]?.stock > 0)) return;
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id && i.optionType === optionType && (i.note || "") === (note || ""));
      if (existing) return prev.map((i) => i === existing ? { ...i, qty: Math.min(product[optionType].stock || i.qty, i.qty + qty) } : i);
      return [...prev, { productId: product.id, optionType, qty, note: note || undefined }];
    });
    flash(`Сагсанд нэмэгдлээ — ${product.name}`);
  };
  const quickAdd = (product) => (product.hasCoffeeSizes || product.hasPowderSizes || lidChoicesFor(product).length > 0) ? openProduct(product) : addToCart(product, availableOptionTypes(product)[0] || "unit", 1);
  const updateQty = (productId, optionType, note, qty) =>
    setCart((prev) => prev.map((i) => i.productId === productId && i.optionType === optionType && (i.note || "") === (note || "") ? { ...i, qty } : i));
  const removeItem = (productId, optionType, note) =>
    setCart((prev) => prev.filter((i) => !(i.productId === productId && i.optionType === optionType && (i.note || "") === (note || ""))));
  const toggleWish = (id) =>
    setWishlist((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);

  const subtotal = useMemo(() => cart.reduce((sum, i) => {
    const p = data.products.find((x) => x.id === i.productId);
    return p ? sum + computeLineTotal(p, i.optionType, i.qty) : sum;
  }, 0), [cart, data.products]);
  const cartCount = cart.reduce((s, i) => s + i.qty, 0);

  const openProduct = (p) => setView({ name: "product", productId: p.id });
  const openProductInBranch = (p, targetBranch) => {
    localStorage.setItem("cuppa:branch:chosen", targetBranch);
    setBranchChosen(true);
    navigate(pathForView({ name: "product", productId: p.id }, data.brands, targetBranch));
    flash(`${BRANCH_OPTIONS.find((o) => o.branch === targetBranch)?.label} дэлгүүр рүү шиллээ`);
  };
  const backFromProduct = () => {
    if (location.key !== "default") navigate(-1);
    else navigate(BRANCH_ROOTS[branch]);
  };
  const handleSearch = (q) => setView({ name: "search", query: q });
  const handleCheckout = () => {
    setCartOpen(false);
    setView({ name: "checkout" });
  };
  const handleConfirm = async (form, _total, requestId) => {
    try {
      const pumpIds = new Set(freePumpProducts(cart, data.products, data.brands, data.categories));
      const orderCart = cart.map(item => {
        const note = (item.note || '').split(' · ').filter(part => !part.startsWith('Syrup pump')).join(' · ');
        const gift = pumpIds.delete(item.productId) ? 'Syrup pump үнэгүй: энэ төрлийн нийт захиалгад 1 ширхэг' : '';
        return { ...item, note: [note, gift].filter(Boolean).join(' · ') };
      });
      const { orderNumber, subtotal, deliveryFee } = await submitOrder({ form, cart: orderCart, products: data.products, requestId, branch });
      setOrderNumber(orderNumber);
      fetchBootstrap().then(setData).catch(error => console.warn('Stock refresh failed', error));
      setCart([]);
      const serverTotal = (subtotal || 0) + (deliveryFee || 0);
      try {
        const invoice = await createQpayInvoice({
          orderNumber, phone: form.phone, description: `CUPPA захиалга ${orderNumber}`,
        });
        setQpayInvoice(invoice);
        setOrderTotal(serverTotal);
        setView({ name: "payment" });
      } catch (qpayErr) {
        flash("QPay нэхэмжлэл үүсгэхэд алдаа гарлаа, Түр хүлээгээд дахин оролдоно уу: " + qpayErr.message);
        setView({ name: "confirmation" });
      }
    } catch (err) {
      flash("Захиалга үүсгэхэд алдаа гарлаа: " + err.message);
    }
    
  };
  const handlePaid = () => setView({ name: "confirmation" });
  const handleResumePayment = async (order, phone) => {
    try {
      const invoice = await createQpayInvoice({
        orderNumber: order.orderNumber, phone, description: `CUPPA захиалга ${order.orderNumber}`,
      });
      setOrderNumber(order.orderNumber);
      setOrderTotal(Number(invoice.amount || 0));
      setQpayInvoice(invoice);
      setView({ name: "payment" });
    } catch (err) {
      flash("QPay нэхэмжлэл үүсгэхэд алдаа гарлаа: " + err.message);
    }
  };

  if (dataStatus === "loading") {
    return (
      <div style={{ minHeight: "100vh", background: T.paper, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <style>{`
          @keyframes cuppa-breathe {
            0%, 100% { transform: scale(0.94); opacity: 0.55; }
            50% { transform: scale(1); opacity: 1; }
          }
        `}</style>

        <img src="/cuppa-logo1.png" alt="CUPPA" style={{ height: 170, animation: "cuppa-breathe 3.2s ease-in-out infinite" }} />
      </div>
    );
  }
  if (SITE_CLOSED) {
    return (
      <div style={{ minHeight: "100vh", background: T.paper, display: "flex", alignItems: "center", justifyContent: "center", padding: 30, textAlign: "center" }}>
        <div style={{ maxWidth: 440 }}>
          <img src="/cuppa-logo1.png" alt="CUPPA" style={{ height: 70, marginBottom: 18 }} />
          <div style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 20, fontWeight: 700, color: T.ink, marginBottom: 10 }}>Сайт түр хугацаагаар зогссон байна</div>
          <div style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 14, color: T.inkSoft, lineHeight: 1.6 }}>
            Бид техникийн бэлтгэл хийж байгаа тул одоогоор шинэ захиалга авахгүй байна. Удахгүй дахин нээгдэнэ. Ойлгож хүлээцтэй хандсанд баярлалаа.
          </div>
        </div>
      </div>
    );
  }
  if (dataStatus === "error") {
    return (
      <div style={{ minHeight: "100vh", background: T.paper, display: "flex", alignItems: "center", justifyContent: "center", padding: 30, textAlign: "center" }}>
        <div style={{ maxWidth: 460 }}>
          <ShieldAlert size={30} color={T.cherry} style={{ marginBottom: 12 }} />
          <div style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 20, fontWeight: 700, color: T.ink, marginBottom: 10 }}>CuppA-тай холбогдож чадсангүй</div>
          <div style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 14, color: T.inkSoft, lineHeight: 1.6, marginBottom: 16 }}>
            Интернэт холболтоо шалгана уу, эсвэл <code>  CuppA  </code>дэлгүүртэй холбогдож мэдээллэнэ үү Баярлалаа
          </div>
          <button onClick={() => loadData()} style={{ ...primaryBtn, marginTop: 16 }}>Дахин оролдох</button>
        </div>
      </div>
    );
  }

  let body;
  if (view.name === "product") {
    const product = data.products.find((p) => p.id === view.productId);
    body = <ProductDetail product={product} onBack={backFromProduct} onOpen={openProduct} wishlist={wishlist}
      onAddToCart={addToCart} onQuickAdd={quickAdd} isWished={product ? wishlist.includes(product.id) : false} onToggleWish={toggleWish}
      branch={branch} onOpenInBranch={openProductInBranch} />;
  } else if (view.name === "home" && branch === "cuppa" && !branchChosen) {
    body = <BranchSelect onChoose={(b) => {
      localStorage.setItem("cuppa:branch:chosen", b);
      setBranchChosen(true);
      if (b !== "cuppa") navigate(BRANCH_ROOTS[b]);
    }} />;
  } else if (view.name === "home") {
    body = <Home setView={setView} onOpen={openProduct} onQuickAdd={quickAdd} wishlist={wishlist} onToggleWish={toggleWish} branch={branch} />;
  } else if (view.name === "category" && categoryRedirectTarget) {
    body = <PageLoading />;
  } else if (view.name === "category") {
    body = <CategoryPage categoryId={view.categoryId} brandFilter={brandFilter} setBrandFilter={setBrandFilter}
      subFilter={subFilter} setSubFilter={setSubFilter} sortBy={sortBy} setSortBy={setSortBy}
      onOpen={openProduct} onQuickAdd={quickAdd} wishlist={wishlist} onToggleWish={toggleWish} setView={setView} />;
  } else if (view.name === "brand") {
    const brand = data.brands.find((b) => slugify(b.name) === view.brandSlug);
    body = <BrandPage brandId={brand?.id} onOpen={openProduct} onQuickAdd={quickAdd} wishlist={wishlist} onToggleWish={toggleWish} setView={setView} />;
  } else if (view.name === "search") {
    body = <SearchPage query={view.query} products={data.products} branch={branch} openProduct={openProduct} onOpenInBranch={openProductInBranch} quickAdd={quickAdd} wishlist={wishlist} toggleWish={toggleWish} />;
  } else if (view.name === "wishlist") {
    body = <WishlistPage wishlist={wishlist} onOpen={openProduct} onQuickAdd={quickAdd} onToggleWish={toggleWish} setView={setView} />;
  } else if (view.name === "checkout") {
    body = <Checkout cart={cart} subtotal={subtotal} onConfirm={handleConfirm} onBack={() => window.history.state?.idx > 0 ? navigate(-1) : setView({ name: "home" })} />;
  } else if (view.name === "payment") {
    body = <QpayPayment orderNumber={orderNumber} subtotal={orderTotal} invoice={qpayInvoice} onPaid={handlePaid} />;
  } else if (view.name === "confirmation") {
    body = <Confirmation orderNumber={orderNumber} onContinue={() => setView({ name: "home" })} onTrack={() => setView({ name: "order-status" })} />;
  } else if (view.name === "training") {
    body = <TrainingPage setView={setView} />;
  } else if (view.name === "training-status") {
    body = <TrainingStatusPage setView={setView} />;
  } else if (view.name === "about") {
    body = <AboutPage />;
  } else if (view.name === "bestseller") {
    body = <BestsellerPage onOpen={openProduct} onQuickAdd={quickAdd} wishlist={wishlist} onToggleWish={toggleWish} setView={setView} />;
  } else if (view.name === "new") {
    body = <NewProductsPage onOpen={openProduct} onQuickAdd={quickAdd} wishlist={wishlist} onToggleWish={toggleWish} setView={setView} />;
  } else if (view.name === "discounts") {
    body = <DiscountsPage onOpen={openProduct} onQuickAdd={quickAdd} wishlist={wishlist} onToggleWish={toggleWish} setView={setView} />;
  } else if (view.name === "order-status") {
    body = <OrderTrackingPage setView={setView} onResumePayment={handleResumePayment} />;
  } else {
    body = (
      <div style={{ textAlign: "center", padding: "80px 20px", color: T.ink }}>
        <h1 style={{ fontSize: 48, margin: 0 }}>404</h1>
        <p>Таны хайсан хуудас олдсонгүй.</p>
        <button onClick={() => setView({ name: "home" })} style={{ ...primaryBtn, marginTop: 16 }}>Нүүр хуудас руу буцах</button>
      </div>
    );
  }

  return (
    <DataContext.Provider value={scopedData}>
      <div style={{ background: T.paper, minHeight: "100vh", display: "flex", flexDirection: "column", fontFamily: "'Ubuntu', sans-serif" }}>
        <Header setView={setView} cartCount={cartCount} wishCount={wishlist.length}
          onOpenCart={() => setCartOpen(true)} onSearch={handleSearch} branch={branch} onSwitchBranch={handleSwitchBranch} />
        <main style={{ flex: 1 }}><Suspense fallback={<PageLoading />}>{body}</Suspense></main>
        <Footer setView={setView} transparent={view.name === "training"} />
        <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} cart={cart} updateQty={updateQty} removeItem={removeItem} subtotal={subtotal} onCheckout={handleCheckout} onQuickAdd={quickAdd} />
        <Toast message={toast} />
        <ScrollToTopButton />
      </div>
    </DataContext.Provider>
  );
}
