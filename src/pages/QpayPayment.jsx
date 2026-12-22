import React, { useState, useEffect } from "react";
import { checkQpayPayment } from "../api.js";
import { T } from "../theme.js";
import { money } from "../utils/format.js";

export default function QpayPayment({ orderNumber, subtotal, invoice, onPaid }) {
  const [status, setStatus] = useState("pending"); // pending | paid | error
  const [error, setError] = useState("");

  useEffect(() => {
    if (!invoice?.invoiceId) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await checkQpayPayment({ invoiceId: invoice.invoiceId, orderNumber });
        if (cancelled) return;
        if (res.paid) {
          setStatus("paid");
          setTimeout(() => onPaid(), 4500);
        }
      } catch (e) {
        if (!cancelled) setError(e.message);
      }
    };
    const interval = setInterval(poll, 3000);
    poll();
    return () => { cancelled = true; clearInterval(interval); };
  }, [invoice?.invoiceId]);

  return (
    <div style={{ maxWidth: 480, margin: "0 auto", padding: "50px 20px 90px", textAlign: "center" }}>
      <h1 style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 24, fontWeight: 700, color: T.ink, marginBottom: 6 }}>QPay-ээр төлөх</h1>
      <div style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 12.5, color: T.inkSoft, marginBottom: 26 }}>
        Захиалга {orderNumber} — {money(subtotal)}
      </div>
      {invoice?.demo && (
        <div style={{
          fontFamily: "'Ubuntu', sans-serif", fontSize: 12, color: T.moss, background: T.cream,
          border: `1px solid ${T.line}`, borderRadius: 10, padding: "8px 14px", marginBottom: 20,
        }}>Туршилтын горим — QPay мерчант эрх тохируулаагүй тул {"15 секундийн дараа автоматаар \"төлөгдсөн\" гэж үзнэ."}</div>
      )}

      {status === "paid" ? (
        <div style={{ padding: "20px 0" }}>
          <img src="/payment-success.svg" alt="" width={200} height={200} style={{ display: "block", margin: "0 auto" }} />
          <div style={{ fontFamily: "'Ubuntu', sans-serif", fontWeight: 600, color: T.ink, marginTop: 10 }}>Төлбөр амжилттай хийгдлээ!</div>
        </div>
      ) : (
        <>
          <div style={{ background: "#fff", borderRadius: 24, padding: "32px 24px", marginBottom: 28, boxShadow: "0 2px 20px rgba(36,28,21,0.08)" }}>
            {invoice?.qrImage && (
              <img
                src={`data:image/png;base64,${invoice.qrImage}`}
                alt="QPay QR"
                style={{ width: 240, height: 240, borderRadius: 16 }}
              />
            )}
            <div style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 13.5, color: T.inkSoft, margin: "18px 0 0" }}>
              Дээрх QR кодыг уншуулж төлбөрөө төлнө үү.
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 10 }}>
              <span className="page-loading-spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />
              <span style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 12, color: T.inkSoft }}>Төлбөр хүлээж байна…</span>
            </div>
          </div>

          {invoice?.urls?.length > 0 && (
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 12.5, color: T.inkSoft, marginBottom: 18 }}>Эсвэл банкны аппаа сонгон шууд төлөх</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "22px 12px" }}>
                {invoice.urls.map((u) => (
                  <a key={u.name} href={u.link} style={{
                    display: "flex", flexDirection: "column", alignItems: "center", gap: 8, textDecoration: "none", color: T.ink,
                  }}>
                    <img src={u.logo} alt="" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} style={{
                      width: 64, height: 64, borderRadius: 18, objectFit: "contain",
                    }} />
                    <span style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 12.5, fontWeight: 600, textAlign: "center", lineHeight: 1.25 }}>{u.name}</span>
                  </a>
                ))}
              </div>
            </div>
          )}
          {error && <div style={{ color: T.cherry, fontSize: 12.5, marginBottom: 14, fontFamily: "'Ubuntu', sans-serif" }}>{error}</div>}
        </>
      )}
    </div>
  );
}
