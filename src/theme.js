

export const T = {
  ink: "#241C15",
  inkSoft: "#5C4E3E",
  paper: "#ffffff",
  card: "#ffffff",  //card ungu
  line: "#d3cecb7c", //card huree
  cherry: "#7A2E2E",
  cherryDark: "#5C2222",
  moss: "#48583A",
  gold: "#8C6A1F", //badge color (darkened from #B8862E for WCAG AA contrast with white text)
  cream: "#F6EFE0",
  green: "#177400",
  blue: "#1b00b4",
  saaral: "#494949",
  lightgreen: "#85f75c",
  grey: "#8C8C8C",
};

const CUPPA_DEFAULTS = { ...T };
// UP sells brewing equipment, not drinks — a cooler, metallic palette fits that better than CUPPA's warm cafe tones.
const UP_PALETTE = {
  ink: "#1B2024", inkSoft: "#4F5962", paper: "#F1F2F3", line: "#c7ccd07c",
  cherry: "#39444B", cherryDark: "#232B30", moss: "#4E5A62", gold: "#9C7A3E", cream: "#E7E9EB",
};

// T's values are mutated in place (not reassigned) so every file that already
// destructured color fields off it keeps reading the current branch's palette.
export function applyBranchPalette(branch) {
  Object.assign(T, branch === "up" ? UP_PALETTE : CUPPA_DEFAULTS);
}

export const iconBtnStyle = { position: "relative", background: "transparent", border: "none", get color() { return T.cream; }, cursor: "pointer", display: "flex", padding: 4 };

export const sideLabel = { fontFamily: "'Ubuntu', sans-serif", fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", get color() { return T.moss; }, marginBottom: 10 };

export const backBtnStyle = { display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", get color() { return T.inkSoft; }, fontFamily: "'Ubuntu', sans-serif", fontSize: 13.5, cursor: "pointer", marginBottom: 20, padding: 0, flexShrink: 0 };

export const subBtn = (active) => ({
  display: "block", width: "100%", textAlign: "left", background: active ? "#E4E1DC" : "transparent",
  color: T.ink, border: `1px solid ${active ? "#E4E1DC" : "transparent"}`,
  borderRadius: 8, padding: "7px 10px", fontFamily: "'Ubuntu', sans-serif", fontSize: 13.5,
  cursor: "pointer", marginBottom: 4,
});

export const stepBtn = { border: "none", background: "none", padding: "9px 12px", cursor: "pointer", get color() { return T.ink; }, display: "flex" };

export const inputStyle = { padding: "11px 13px", borderRadius: 10, get border() { return `1px solid ${T.line}`; }, fontFamily: "'Ubuntu', sans-serif", fontSize: 14, get background() { return T.card; }, get color() { return T.ink; }, outline: "none", boxSizing: "border-box" };

export const primaryBtn = { get background() { return T.cherry; }, color: "#fff", border: "none", borderRadius: 999, padding: "11px 20px", fontFamily: "'Ubuntu', sans-serif", fontWeight: 600, fontSize: 13.5, cursor: "pointer" };
