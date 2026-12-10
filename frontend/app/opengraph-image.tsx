import { ImageResponse } from "next/og";

import { SITE_TITLE } from "@/lib/site";

// Preview shown when a link to the site is shared.
export const alt = SITE_TITLE;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 96,
          background: "#0f172a",
          color: "#f8fafc",
        }}
      >
        <div style={{ display: "flex", fontSize: 112 }}>Tickordo</div>
        <div style={{ display: "flex", marginTop: 24, fontSize: 48 }}>
          AI-powered support ticket triage
        </div>
        <div
          style={{
            display: "flex",
            marginTop: 64,
            fontSize: 32,
            color: "#60a5fa",
          }}
        >
          Category · Priority · Sentiment · Suggested action
        </div>
      </div>
    ),
    size,
  );
}
