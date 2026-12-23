import { HScrollEnhancer } from "@/components/HScrollEnhancer";
import type { Metadata, Viewport } from "next";
import "@fontsource/ibm-plex-sans-thai/latin-400.css";
import "@fontsource/ibm-plex-sans-thai/latin-500.css";
import "@fontsource/ibm-plex-sans-thai/latin-600.css";
import "@fontsource/ibm-plex-sans-thai/latin-700.css";
import "@fontsource/ibm-plex-sans-thai/thai-400.css";
import "@fontsource/ibm-plex-sans-thai/thai-500.css";
import "@fontsource/ibm-plex-sans-thai/thai-600.css";
import "@fontsource/ibm-plex-sans-thai/thai-700.css";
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
  themeColor: "#f2ece2",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const THEME_BOOT = `(function(){try{var u=new URLSearchParams(location.search).get("look");if(u==="a"||u==="b")localStorage.setItem("pos-look",u);var k=localStorage.getItem("pos-look")==="b"?"b":"a";var t=JSON.parse(localStorage.getItem("pos-theme")||"{}"),m=t.m||"auto",d=m==="dark";if(m==="auto"){var n=new Date().getHours();d=n>=18||n<6}var h=document.documentElement;h.dataset.theme=d?"dark":"light";if(k==="b")h.dataset.look="b";var c=document.querySelector('meta[name="theme-color"]');if(c)c.setAttribute("content",k==="b"?(d?"#0a0f1d":"#eef1f6"):(d?"#1e1914":"#f2ece2"))}catch(e){}})()`;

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
