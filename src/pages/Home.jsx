import React, { useContext, useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { DataContext } from "../context/DataContext.jsx";
import { CategoryIcon } from "../components/CategoryIcon.jsx";
import { ProductRail } from "../components/ProductRail.jsx";
import { availableOptionTypes } from "../utils/products.js";
import { money, formatCountdown } from "../utils/format.js";
import "./Home.css";
import { sortHomeCategories } from "../utils/homeCategories.js";
import { displayCategoryForBranch } from "../data/branchCatalog.js";

const heroKicker = {
  position: "absolute", top: 16, left: 16, zIndex: 3,
  fontFamily: "'Ubuntu', sans-serif", fontSize: 13, fontWeight: 700, letterSpacing: "0.03em", textTransform: "uppercase",
  color: "#fff", background: "rgba(36,28,21,0.55)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)",
  border: "1px solid rgba(255,255,255,0.25)", boxShadow: "0 2px 10px rgba(36,28,21,0.18)",
  padding: "8px 16px", borderRadius: 999, margin: 0, whiteSpace: "nowrap",
};

export default function Home({ setView, onOpen, onQuickAdd, wishlist, onToggleWish, branch }) {
  const { categories, products } = useContext(DataContext);
  const [expandedCat, setExpandedCat] = useState(null);
  const catTrack = useRef(null);
  const scrollCats = (dir) => catTrack.current?.scrollBy({ left: dir * 300, behavior: "smooth" });
  const categoryList = sortHomeCategories(categories).map(c => displayCategoryForBranch(c, branch));
  const slides = products.filter(p => p.tag === "бестселлэр" && p.images?.length).slice(0, 6);
  const [index, setIndex] = useState(0);
  const [playing] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const touch = useRef(null);
  const swiped = useRef(false);
  const [, tick] = useState(0);
  const activeIndex = slides.length ? index % slides.length : 0;
  const current = slides[activeIndex];
  const option = current ? current[availableOptionTypes(current)[0]] : null;
  const countdown = current?.discountEndsAt ? formatCountdown(current.discountEndsAt) : null;
  const move = delta => setIndex(i => (i + delta + slides.length) % slides.length);
  useEffect(() => {
    if (slides.length < 2 || !playing) return;
    const timer = setInterval(() => setIndex(i => (i + 1) % slides.length), 6000);
    return () => clearInterval(timer);
  }, [slides.length, playing]);
  useEffect(() => {
    if (!current?.discountEndsAt) return;
    const timer = setInterval(() => tick(i => i + 1), 1000);
    return () => clearInterval(timer);
  }, [current?.discountEndsAt]);
  const collections = [
    { title: "Хямдралтай бараанууд", tag: "хямдралтай", view: "discounts" },
    { title: "Шинэ бүтээгдэхүүн", tag: "шинэ", view: "new" },
  ];
  return (
    <div className="home-page"><div className="home-container">
      {current && <section className="home-hero" aria-label="Онцлох бүтээгдэхүүн">
        <p style={heroKicker}>Онцлох бүтээгдэхүүнүүд</p>
        <div className="home-hero-copy">
          <h1>{current ? current.name : "Өдөр бүрийн кофены таашаал"}</h1>
          {option && <div className="home-price"><strong>{money(option.price)}</strong>{option.originalPrice > option.price && <del>{money(option.originalPrice)}</del>}</div>}
          {countdown && <p className="home-countdown">Хямдрал дуусахад: {countdown}</p>}
          <div className="home-actions">
            <button className="home-primary" onClick={() => setView({ name: "bestseller" })}>Бүгдийг үзэх<ArrowRight size={17} /></button>
          </div>
        </div>
        <div className="home-hero-media" onTouchStart={e => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; swiped.current = false; }}
          onTouchEnd={e => {
            if (!touch.current || slides.length < 2) return;
            const dx = e.changedTouches[0].clientX - touch.current.x;
            const dy = e.changedTouches[0].clientY - touch.current.y;
            if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) { swiped.current = true; move(dx < 0 ? 1 : -1); }
            touch.current = null;
          }}>
          {slides.length > 1 && <button className="home-side-product home-side-prev" onClick={() => move(-1)} aria-label="Өмнөх онцлох бараа"><img src={slides[(activeIndex - 1 + slides.length) % slides.length].images[0]} alt="" /></button>}
          {slides.length > 1 && <button className="home-side-product home-side-next" onClick={() => move(1)} aria-label="Дараах онцлох бараа"><img src={slides[(activeIndex + 1) % slides.length].images[0]} alt="" /></button>}
          {current ? <button className="home-image-button" onClick={() => { if (swiped.current) { swiped.current = false; return; } onOpen(current); }} aria-label={`${current.name} үзэх`}><img src={current.images[0]} alt={current.name} className="home-product-image" fetchPriority="high" /></button> : <img src="/training-hero-latte.jpg" alt="Латте арттай кофе" className="home-welcome-image" fetchPriority="high" />}
          {slides.length > 1 && <div className="home-slide-controls">
            <button onClick={() => move(-1)} aria-label="Өмнөх бараа"><ChevronLeft size={18} /></button>
            <div className="home-dots">{slides.map((p, i) => <button key={p.id} aria-label={`Слайд ${i + 1}`} aria-pressed={i === activeIndex} onClick={() => setIndex(i)}><span /></button>)}</div>
            <button onClick={() => move(1)} aria-label="Дараах бараа"><ChevronRight size={18} /></button>
          </div>}
        </div>
      </section>}
      <section className="home-section home-section-gray" id="home-categories" aria-labelledby="home-categories-title">
        <div className="home-section-heading"><div><h2 id="home-categories-title">Барааны ангилал</h2></div></div>
        <div className="home-category-carousel-wrap">
          <div className="home-category-carousel" ref={catTrack}>
            {categoryList.map(c => {
              const img = c.tileImage || products.find(p => p.categoryId === c.id && p.images?.length)?.images[0];
              const expanded = !c.directLink && expandedCat === c.id;
              const subs = (c.sub || []).slice(0, 5);
              return (
                <div key={c.id} className={`home-category-photo-card${expanded ? " expanded" : ""}`}>
                  <div className={`home-category-photo-inner${expanded ? " expanded" : ""}`}
                    style={img ? { backgroundImage: `url(${img})` } : undefined}
                    onMouseEnter={() => { if (!c.directLink) setExpandedCat(c.id); }} onMouseLeave={() => setExpandedCat(null)}>
                    {!img && <div className="home-category-photo-fallback"><CategoryIcon icon={c.icon} size={40} color="#fff" /></div>}
                    {!expanded && <>
                      <button className="home-category-photo-hit"
                        onClick={() => c.directLink ? setView({ name: "category", categoryId: c.id }) : setExpandedCat(c.id)}
                        aria-label={c.name} />
                      <div className="home-category-photo-title"><span>{c.name}</span></div>
                    </>}
                    {expanded && (
                      <div className="home-category-expanded-content">
                        <button className="home-category-photo-title-btn" onClick={() => setView({ name: "category", categoryId: c.id })}>Бүгд</button>
                        {subs.length > 0 && <div className="home-category-sublist">
                          {subs.map(s => (
                            <button key={s} className="home-category-sub-row" onClick={() => setView({ name: "category", categoryId: c.id, sub: s })}>
                              <span>{s}</span><ArrowRight size={13} />
                            </button>
                          ))}
                        </div>}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="home-category-nav">
            <button onClick={() => scrollCats(-1)} aria-label="Өмнөх ангилал"><ChevronLeft size={18} /></button>
            <button onClick={() => scrollCats(1)} aria-label="Дараах ангилал"><ChevronRight size={18} /></button>
          </div>
        </div>
      </section>
      {collections.map(collection => {
        const items = products.filter(p => p.tag === collection.tag).sort((a, b) =>
          ((Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)) || Number(b.id) - Number(a.id));
        return <section className={`home-section${collection.view === "new" ? " home-section-gray" : ""}`} key={collection.view} aria-labelledby={`home-${collection.view}`}>
          <div className="home-section-heading"><div><h2 id={`home-${collection.view}`}>{collection.title}</h2></div><button className="home-text-link" onClick={() => setView({ name: collection.view })}>Бүгдийг үзэх <ArrowRight size={16} /></button></div>
          <ProductRail items={items} onOpen={onOpen} onQuickAdd={onQuickAdd} wishlist={wishlist} onToggleWish={onToggleWish} />
          {!items.length && <p className="home-empty">Одоогоор бүтээгдэхүүн нэмэгдээгүй байна.</p>}
        </section>;
      })}
    </div></div>
  );
}
