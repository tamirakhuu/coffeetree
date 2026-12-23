import { MobileDrawer } from "./MobileDrawer.jsx";
import { CategoryMenu } from "./CategoryMenu.jsx";
import { BrandMenu } from "./BrandMenu.jsx";
export { MobileDrawer } from "./MobileDrawer.jsx";
import React, { useEffect, useState, useRef, useContext } from "react";
import { T, sideLabel, iconBtnStyle } from "../theme.js";
import { CategoryIcon } from "./CategoryIcon.jsx";
import { X, ShoppingBag, Heart, Search, ChevronDown, Menu } from "lucide-react";
import { DataContext } from "../context/DataContext.jsx";
import { BRANCH_LABELS, BRANCH_OPTIONS } from "../routing.js";

export const NavButton = React.forwardRef(function NavButton({ onClick, active, children, ...props }, ref) {
  return (
    <button ref={ref} onClick={onClick} {...props}
      style={{
        background: active ? "rgba(255,255,255,0.08)" : "transparent", border: "none", color: T.cream, opacity: 0.85,
        fontFamily: "'Ubuntu', sans-serif", fontSize: 14, fontWeight: 500, padding: "8px 10px",
        borderRadius: 8, cursor: "pointer", display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap",
      }}
      onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.08)")}
      onMouseLeave={(e) => (e.currentTarget.style.background = active ? "rgba(255,255,255,0.08)" : "transparent")}
    >{children}</button>
  );
});

export function ProductsMegaMenu({ categories, brands, activeCat, setActiveCat, onGoCategory, onGoBrand, left, section = "products" }) {
  const activeCategory = categories.find((c) => c.id === activeCat) || categories[0];
  return (
    <div className="cuppa-megamenu" style={{
      position: "absolute", top: "calc(100% + 10px)", left, transform: "translateX(-50%)",
      background: T.card, border: `1px solid ${T.line}`,
      borderRadius: 14, padding: "22px 24px", display: "flex", gap: 32, boxShadow: "0 24px 50px rgba(0,0,0,.35)",
      zIndex: 120, minWidth: 220, maxHeight: "75vh", overflowY: "auto",
    }}>
      {section === "products" && <div className="cuppa-megamenu-col" style={{ minWidth: 170 }}>
        <div style={sideLabel}>Бүтээгдэхүүн</div>
        <CategoryMenu categories={categories} onSelect={onGoCategory} />
      </div>}
      {section === "brands" && <div className="cuppa-megamenu-col" style={{ minWidth: 150 }}>
        <div style={sideLabel}>Брэнд</div>
        <BrandMenu brands={brands} onSelect={onGoBrand} />
        {brands.length === 0 && (
          <div style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 13, color: T.inkSoft, opacity: 0.7 }}>Брэнд алга</div>
        )}
      </div>}
    </div>
  );
}

export function Header({ setView, cartCount, wishCount, onOpenCart, onSearch, branch, onSwitchBranch }) {
  const { categories, brands, products } = useContext(DataContext);
  const brandsInBranch = brands.filter((b) => products.some((p) => p.brandId === b.id));
  const [q, setQ] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeCat, setActiveCat] = useState(null);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const navRef = useRef(null);
  const branchRef = useRef(null);
  const menuTriggerRef = useRef(null);
  const brandTriggerRef = useRef(null);
  const [menuLeft, setMenuLeft] = useState(0);

  useEffect(() => {
    if (categories.length && activeCat == null) setActiveCat(categories[0].id);
  }, [categories, activeCat]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (navRef.current && !navRef.current.contains(e.target)) setMenuOpen(false);
      if (branchRef.current && !branchRef.current.contains(e.target)) setBranchMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        if (navRef.current?.contains(document.activeElement)) {
          (menuOpen === "brands" ? brandTriggerRef : menuTriggerRef).current?.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    const trigger = menuOpen === "brands" ? brandTriggerRef.current : menuTriggerRef.current;
    if (menuOpen && trigger) {
      setMenuLeft(trigger.offsetLeft + trigger.offsetWidth / 2);
    }
  }, [menuOpen]);

  const goCategory = (id, sub = '') => { setView({ name: "category", categoryId: id, sub }); setMenuOpen(false); setDrawerOpen(false); };
  const goBrand = (brandId, categoryId, sub) => { setView({ name: "brand", brandId, categoryId, sub }); setMenuOpen(false); setDrawerOpen(false); };

  return (
    <>
    <header style={{
      background: branch === "up" ? "rgba(28,32,36,.72)" : "rgba(36,28,20,.65)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)",
      color: T.cream, position: "sticky", top: 0, zIndex: 100, borderBottom: "1px solid rgba(255,255,255,.08)",
    }}>
      <div className="cuppa-header-row" style={{ maxWidth: 1180, margin: "0 auto", padding: "14px 20px", display: "flex", alignItems: "center", gap: 24, flexWrap: "wrap" }}>
        <div className="cuppa-logo" onClick={() => setView({ name: "home" })} style={{ cursor: "pointer", display: "flex", alignItems: "center" }}>
          <img src={branch === "up" ? "/up-logo.png" : "/cuppa-logo.png"} alt={branch === "up" ? "UP" : "CUPPA"} style={{ height: branch === "up" ? 32 : 26, display: "block" }} />
        </div>

        {branch && onSwitchBranch && (
          <div ref={branchRef} className="cuppa-branch-switcher" style={{ position: "relative" }}>
            <button onClick={() => setBranchMenuOpen((v) => !v)} aria-label="Салбар сэлгэх" aria-expanded={branchMenuOpen} style={{
              display: "flex", alignItems: "center", gap: 4, background: "rgba(255,255,255,0.08)", border: "none",
              color: T.cream, fontFamily: "'Ubuntu', sans-serif", fontSize: 13, fontWeight: 600, padding: "7px 10px",
              borderRadius: 999, cursor: "pointer", whiteSpace: "nowrap",
            }}>
              {BRANCH_LABELS[branch]} <ChevronDown size={13} style={{ transform: branchMenuOpen ? "rotate(180deg)" : "none", transition: "transform .25s" }} />
            </button>
            {branchMenuOpen && (
              <div style={{
                position: "absolute", top: "calc(100% + 8px)", left: 0, background: T.card, border: `1px solid ${T.line}`,
                borderRadius: 12, padding: 6, display: "flex", flexDirection: "column", gap: 2, boxShadow: "0 24px 50px rgba(0,0,0,.35)",
                zIndex: 120, minWidth: 140,
              }}>
                {BRANCH_OPTIONS.map(({ branch: b, label }) => (
                  <button key={b} onClick={() => { setBranchMenuOpen(false); onSwitchBranch(b); }} style={{
                    display: "block", width: "100%", textAlign: "left", background: b === branch ? "#E4E1DC" : "transparent",
                    color: T.ink, border: "none", borderRadius: 8, padding: "8px 10px", fontFamily: "'Ubuntu', sans-serif",
                    fontSize: 13.5, cursor: "pointer",
                  }}>{label}</button>
                ))}
              </div>
            )}
          </div>
        )}

        <nav ref={navRef} className="cuppa-nav" style={{ position: "relative", flex: 1 }}>
          <button className="cuppa-hamburger" onClick={() => setDrawerOpen(true)} aria-label="Цэс" style={iconBtnStyle}>
            <Menu size={21} />
          </button>
          <div className="cuppa-nav-links" style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            <NavButton ref={menuTriggerRef} active={menuOpen === "products"} aria-expanded={menuOpen === "products"} onClick={() => setMenuOpen((v) => v === "products" ? false : "products")}>
              Бүтээгдэхүүн <ChevronDown size={14} style={{ transform: menuOpen === "products" ? "rotate(180deg)" : "none", transition: "transform .35s" }} />
            </NavButton>
            <NavButton ref={brandTriggerRef} active={menuOpen === "brands"} aria-expanded={menuOpen === "brands"} onClick={() => setMenuOpen((v) => v === "brands" ? false : "brands")}>
              Брэнд <ChevronDown size={14} style={{ transform: menuOpen === "brands" ? "rotate(180deg)" : "none", transition: "transform .35s" }} />
            </NavButton>
            <NavButton onClick={() => { setMenuOpen(false); setView({ name: "bestseller" }); }}>Бестселлэр</NavButton>
            <NavButton onClick={() => { setMenuOpen(false); setView({ name: "training" }); }}>Сургалт</NavButton>
          </div>

          {menuOpen && (
            <ProductsMegaMenu categories={categories} brands={brandsInBranch} section={menuOpen}
              activeCat={activeCat} setActiveCat={setActiveCat} onGoCategory={goCategory} onGoBrand={goBrand}
              left={menuLeft} />
          )}
        </nav>

        <form className={`cuppa-search-form${searchOpen ? " cuppa-search-open" : ""}`} onSubmit={(e) => { e.preventDefault(); onSearch(q); setSearchOpen(false); }}
          style={{ display: "flex", alignItems: "center", background: "rgba(253, 252, 252, 0.43)", borderRadius: 999, padding: "6px 12px", gap: 8, width: 200 }}>
          <Search size={15} style={{ opacity: 0.7, flexShrink: 0 }} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Хайх..." autoFocus={searchOpen} className="cuppa-search-input"
            style={{ background: "transparent", border: "none", outline: "none", color: T.ink, fontFamily: "'Ubuntu', sans-serif", fontSize: 13, width: "100%" }} />
          {searchOpen && (
            <button type="button" onClick={() => setSearchOpen(false)} aria-label="Хайлт хаах" style={{ background: "none", border: "none", cursor: "pointer", color: T.paper, opacity: 0.75, display: "flex", flexShrink: 0, padding: 0 }}>
              <X size={16} />
            </button>
          )}
        </form>

        <div className="cuppa-icons" style={{ display: "flex", alignItems: "center", gap: 18 }}>
          {!searchOpen && (
            <button className="cuppa-search-toggle" onClick={() => setSearchOpen(true)} aria-label="Хайх" style={iconBtnStyle}>
              <Search size={19} />
            </button>
          )}
          <div className={`cuppa-icons-rest${searchOpen ? " cuppa-icons-rest-hidden" : ""}`} style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <button onClick={() => setView({ name: "wishlist" })} aria-label="Хүслийн жагсаалт" style={iconBtnStyle}>
              <Heart size={19} /> {wishCount > 0 && <Badge n={wishCount} />}
            </button>
            <button onClick={onOpenCart} aria-label="Сагс" style={iconBtnStyle}>
              <ShoppingBag size={19} /> {cartCount > 0 && <Badge n={cartCount} />}
            </button>
          </div>
        </div>
      </div>
    </header>
    <MobileDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)}
      categories={categories} brands={brandsInBranch} onGoCategory={goCategory} onGoBrand={goBrand} setView={setView}
      branch={branch} onSwitchBranch={onSwitchBranch} />
    </>
  );
}

export function Badge({ n }) {
  return <span style={{
    position: "absolute", top: -3, right: -3, background: T.cherry, color: "#fff",
    fontSize: 10, fontWeight: 700, borderRadius: 999, minWidth: 16, height: 16,
    display: "flex", alignItems: "center", justifyContent: "center", padding: "0 3px",
    fontFamily: "'Ubuntu', sans-serif",
  }}>{n}</span>;
}
