import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "POS ร้านอาหาร",
    short_name: "POS",
    description: "ระบบขายหน้าร้านและสั่งอาหารผ่าน QR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f3ede1",
    theme_color: "#f3ede1",
    lang: "th",
    icons: [
      { src: "/icon-v2-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-v2-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-v2-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
