import { ImageResponse } from "next/og";
import { getPlan } from "@/lib/plans";

/**
 * Preview card for shared subscription links. Drawn rather than a photo: there
 * is no listing to show, and the site logo is too heavy for WhatsApp to use.
 */

export const alt = "Subscribe to SafeHome";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  const monthly = getPlan("standard-monthly")?.price;
  const premium = getPlan("premium")?.price;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "72px 88px",
          background: "linear-gradient(135deg, #1E3A8A 0%, #2D9F84 100%)",
          color: "#FFFFFF",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ fontSize: 40, fontWeight: 700, opacity: 0.9 }}>🏡 SafeHome</div>
        <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.1, marginTop: 24 }}>
          Subscribe and start connecting
        </div>
        <div style={{ fontSize: 34, marginTop: 24, opacity: 0.92 }}>
          Message room owners, match with roommates and book services.
        </div>
        <div style={{ display: "flex", gap: 24, marginTop: 48 }}>
          {[
            { label: "Monthly", price: monthly },
            { label: "Premium", price: premium },
          ].map((p) => (
            <div
              key={p.label}
              style={{
                display: "flex",
                alignItems: "baseline",
                gap: 12,
                padding: "16px 28px",
                borderRadius: 20,
                background: "rgba(255,255,255,0.16)",
                fontSize: 34,
              }}
            >
              <span style={{ fontWeight: 800 }}>£{p.price}</span>
              <span style={{ opacity: 0.85 }}>{p.label} / month</span>
            </div>
          ))}
        </div>
      </div>
    ),
    size
  );
}
