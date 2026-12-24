import React from "react";
import { T } from "../theme.js";
import { BRANCH_LABELS } from "../routing.js";

export function CrossBranchPrompt({ prompt, onCancel, onConfirm }) {
  if (!prompt) return null;
  return (
    <div onClick={onCancel} style={{
      position: "fixed", inset: 0, background: "rgba(36,28,20,.45)", zIndex: 200,
      display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
    }}>
      <div onClick={(e) => e.stopPropagation()} style={{
        background: T.paper, borderRadius: 16, maxWidth: 360, width: "100%",
        padding: 24, boxShadow: "0 10px 30px rgba(0,0,0,.2)",
      }}>
        <div style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 16, fontWeight: 700, color: T.ink, marginBottom: 10 }}>
          {BRANCH_LABELS[prompt.targetBranch]} дэлгүүр рүү шилжих үү?
        </div>
        <div style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 14, color: T.inkSoft, marginBottom: 20 }}>
          Энэ бараа зөвхөн {BRANCH_LABELS[prompt.targetBranch]} дэлгүүрт байдаг тул харахын тулд тухайн дэлгүүр рүү шилжих шаардлагатай.
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button onClick={onCancel} style={{
            flex: 1, padding: "12px 16px", borderRadius: 999, cursor: "pointer",
            border: `1.5px solid ${T.line}`, background: "transparent", color: T.ink,
            fontFamily: "'Ubuntu', sans-serif", fontWeight: 600, fontSize: 14,
          }}>Болих</button>
          <button onClick={() => onConfirm(prompt.product, prompt.targetBranch)} style={{
            flex: 1, padding: "12px 16px", borderRadius: 999, cursor: "pointer",
            border: "none", background: T.cherry, color: "#fff",
            fontFamily: "'Ubuntu', sans-serif", fontWeight: 600, fontSize: 14,
          }}>Тийм, шилжих</button>
        </div>
      </div>
    </div>
  );
}
