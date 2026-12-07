import React, { useEffect, useState } from "react";
import { T } from "../theme.js";
import { ProductCard } from "./ProductCard.jsx";

const PAGE_SIZE = 16;

export function ProductGrid({ items, onOpen, onQuickAdd, wishlist, onToggleWish, emptyMessage, resetKey }) {
  const [visible, setVisible] = useState(PAGE_SIZE);
  useEffect(() => { setVisible(PAGE_SIZE); }, [resetKey]);
  const shown = items.slice(0, visible);
  return (
    <>
      <div className="cuppa-product-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 20 }}>
        {shown.map((p) => (
          <ProductCard key={p.id} product={p} onOpen={onOpen} onQuickAdd={onQuickAdd}
            isWished={wishlist.includes(p.id)} onToggleWish={onToggleWish} />
        ))}
        {items.length === 0 && <div style={{ color: T.inkSoft, fontFamily: "'Ubuntu', sans-serif" }}>{emptyMessage}</div>}
      </div>
      {visible < items.length && (
        <div style={{ display: "flex", justifyContent: "center", marginTop: 28 }}>
          <button onClick={() => setVisible((v) => v + PAGE_SIZE)} style={{
            fontFamily: "'Ubuntu', sans-serif", fontSize: 13.5, fontWeight: 600, color: T.ink,
            background: T.card, border: `1px solid ${T.line}`, borderRadius: 999, padding: "11px 26px", cursor: "pointer",
          }}>Дараах үзэх</button>
        </div>
      )}
    </>
  );
}
