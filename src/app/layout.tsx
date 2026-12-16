import type { Metadata, Viewport } from "next";
import "@fontsource/kanit/latin-600.css";
import "@fontsource/kanit/thai-600.css";
import "@fontsource/sarabun/latin-400.css";
import "@fontsource/sarabun/thai-400.css";
import "@fontsource/sarabun/latin-700.css";
import "@fontsource/sarabun/thai-700.css";
import "./globals.css";
import { ServiceWorker } from "@/components/ServiceWorker";

export const metadata: Metadata = {
  title: { default: "POS", template: "%s · POS" },
  description: "ระบบขายหน้าร้านและสั่งอาหารผ่าน QR",
  applicationName: "POS",
  appleWebApp: { capable: true, title: "POS", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#f3ede1",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body>
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
