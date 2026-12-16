import React from "react";
import { T, primaryBtn } from "../theme.js";

export default function BranchSelect({ onChoose }) {
  const options = [
    { branch: "cuppa", label: "CUPPA" },
    { branch: "up", label: "UP" },
    { branch: "yarmag", label: "CUPPA Яармаг" },
  ];
  return (
    <div style={{ maxWidth: 480, margin: "0 auto", padding: "80px 20px", textAlign: "center", fontFamily: "'Ubuntu', sans-serif" }}>
      <img src="/cuppa-logo.png" alt="CUPPA" style={{ height: 36, marginBottom: 24 }} />
      <h1 style={{ fontSize: 22, color: T.ink, marginBottom: 32 }}>Салбараа сонгоно уу</h1>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {options.map((o) => (
          <button key={o.branch} onClick={() => onChoose(o.branch)} style={{ ...primaryBtn, padding: "16px 20px", borderRadius: 14, fontSize: 15 }}>
            {o.label} сонгох
          </button>
        ))}
      </div>
    </div>
  );
}
