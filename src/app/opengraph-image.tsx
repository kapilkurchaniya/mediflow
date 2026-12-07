import { ImageResponse } from "next/og";

export const alt = "MediFlow — Pharmacy Operating System for Modern Indian Pharmacies";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

const PILLARS = [
  "Offline-First POS Billing",
  "FEFO Batch & Expiry Control",
  "GST & Double-Entry Accounting",
  "Schedule H / H1 / X Compliance",
];

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background:
            "linear-gradient(135deg, #062c2b 0%, #0b4a46 48%, #0f766e 100%)",
          color: "#f8fafc",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        {/* Top brand bar */}
        <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
          <div
            style={{
              width: "56px",
              height: "56px",
              borderRadius: "14px",
              background: "#14b8a6",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "28px",
              fontWeight: 800,
              color: "#042f2e",
            }}
          >
            M
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: "28px", fontWeight: 700, letterSpacing: "-0.02em" }}>
              MediFlow
            </span>
            <span style={{ fontSize: "16px", color: "#99f6e4", fontWeight: 500 }}>
              Pharmacy Operating System
            </span>
          </div>
        </div>

        {/* Center headline */}
        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "980px" }}>
          <div
            style={{
              fontSize: "56px",
              fontWeight: 800,
              lineHeight: 1.12,
              letterSpacing: "-0.03em",
              color: "#ffffff",
            }}
          >
            Billing, Batch Inventory &amp; GST Accounting Built for Indian Pharmacies
          </div>
          <div style={{ fontSize: "24px", lineHeight: 1.4, color: "#cbd5e1" }}>
            Fast counter checkout, FEFO expiry alerts, GSTR-1 / 2B reconciliation, and multi-branch control.
          </div>
        </div>

        {/* Bottom feature pills */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "14px" }}>
          {PILLARS.map((label) => (
            <div
              key={label}
              style={{
                padding: "10px 18px",
                borderRadius: "9999px",
                background: "rgba(255, 255, 255, 0.12)",
                border: "1px solid rgba(255, 255, 255, 0.22)",
                fontSize: "18px",
                fontWeight: 600,
                color: "#ecfeff",
              }}
            >
              {label}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size }
  );
}
