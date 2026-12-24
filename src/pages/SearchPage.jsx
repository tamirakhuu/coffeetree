import { prioritizeTaggedProducts } from "../utils/products.js";
import React, { useState } from "react";
import { T } from "../theme.js";
import { ProductCard } from "../components/ProductCard.jsx";
import { CrossBranchPrompt } from "../components/CrossBranchPrompt.jsx";
import { productInBranch, homeBranchOf } from "../data/branchCatalog.js";
import { BRANCH_LABELS } from "../routing.js";

export default function SearchPage({ query, products, branch, openProduct, onOpenInBranch, quickAdd, wishlist, toggleWish }) {
    const [crossBranchPrompt, setCrossBranchPrompt] = useState(null);
    const q = query.toLowerCase();
    const results = prioritizeTaggedProducts(products.filter((p) => p.name.toLowerCase().includes(q) || (p.origin || "").toLowerCase().includes(q)));
    const openResult = (p) => {
      if (!branch || productInBranch(p, branch)) { openProduct(p); return; }
      const targetBranch = homeBranchOf(p);
      if (!targetBranch) { openProduct(p); return; }
      setCrossBranchPrompt({ product: p, targetBranch });
    };
    return (
      <div style={{ maxWidth: 1180, margin: "0 auto", padding: "40px 20px 90px" }}>
        <h1 style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 24, fontWeight: 700, color: T.ink, marginBottom: 6 }}>“{query}” хайлтын үр дүн</h1>
        <div style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 12.5, color: T.inkSoft, marginBottom: 22 }}>{results.length} олдлоо</div>
        <div className="cuppa-product-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 18 }}>
          {results.map((p) => {
            const offBranch = branch && !productInBranch(p, branch);
            const targetBranch = offBranch ? homeBranchOf(p) : null;
            return (
              <ProductCard key={p.id} product={p} onOpen={openResult} onQuickAdd={quickAdd}
                isWished={wishlist.includes(p.id)} onToggleWish={toggleWish}
                badge={targetBranch ? `${BRANCH_LABELS[targetBranch]} дэлгүүрт байгаа` : null} />
            );
          })}
        </div>
        <CrossBranchPrompt prompt={crossBranchPrompt} onCancel={() => setCrossBranchPrompt(null)}
          onConfirm={(p, tb) => { onOpenInBranch(p, tb); setCrossBranchPrompt(null); }} />
      </div>
    );
}
