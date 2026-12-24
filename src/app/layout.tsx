import { HScrollEnhancer } from "@/components/HScrollEnhancer";
import type { Metadata, Viewport } from "next";
import "@fontsource/anuphan/latin-400.css";
import "@fontsource/anuphan/latin-500.css";
import "@fontsource/anuphan/latin-600.css";
import "@fontsource/anuphan/latin-700.css";
import "@fontsource/anuphan/thai-400.css";
import "@fontsource/anuphan/thai-500.css";
import "@fontsource/anuphan/thai-600.css";
import "@fontsource/anuphan/thai-700.css";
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
  themeColor: "#ede6da",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const THEME_BOOT = `(function(){try{var t=JSON.parse(localStorage.getItem("pos-theme")||"{}"),m=t.m||"auto",d=m==="dark";if(m==="auto"){var n=new Date().getHours();d=n>=18||n<6}document.documentElement.dataset.theme=d?"dark":"light";var c=document.querySelector('meta[name="theme-color"]');if(c)c.setAttribute("content",d?"#15110e":"#ede6da")}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" suppressHydrationWarning>
      <head>
        {/* set the theme before first paint so a dark booth never flashes white */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>
        {children}
        <HScrollEnhancer />
        <ServiceWorker />
      </body>
    </html>
  );
}
