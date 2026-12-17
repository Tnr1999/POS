import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Menu photos (<= 1 MB after the browser resizes them) travel through a server action; the default cap is exactly 1 MB.
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
  // Old bookmarks and installed home-screen shortcuts keep working.
  async redirects() {
    return [
      { source: "/pos", destination: "/shop", permanent: true },
      { source: "/kitchen", destination: "/shop/kitchen", permanent: true },
      { source: "/booth", destination: "/event", permanent: true },
      { source: "/booth/:id", destination: "/event/:id", permanent: true },
      { source: "/booth/:id/summary", destination: "/event/:id/summary", permanent: true },
      { source: "/reports", destination: "/shop/reports", permanent: true },
      { source: "/admin", destination: "/shop/manage", permanent: true },
      { source: "/admin/menu", destination: "/shop/menu", permanent: true },
      { source: "/admin/stock", destination: "/shop/stock", permanent: true },
      { source: "/admin/tables", destination: "/shop/tables", permanent: true },
      { source: "/admin/tables/qr", destination: "/shop/tables/qr", permanent: true },
      { source: "/admin/booths", destination: "/event/booths", permanent: true },
      { source: "/admin/settings", destination: "/settings", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
      {
        // The service worker must always be re-checked, or fixes never reach installed apps.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        // Staff and receipt pages hold business data: never let a shared cache keep them.
        source: "/:path(shop|event|settings|receipt)/:rest*",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
    ];
  },
};

export default nextConfig;
