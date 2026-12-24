"use client";

import { useEffect, useState } from "react";

type Mode = "auto" | "light" | "dark";
const KEY = "pos-theme";
const NEXT: Record<Mode, Mode> = { auto: "light", light: "dark", dark: "auto" };
const LABEL: Record<Mode, string> = { auto: "อัตโนมัติ", light: "สว่าง", dark: "มืด" };

/** "auto" = dark from 18:00 to 06:00, the hours a booth is under lights at night. */
function resolve(m: Mode): "light" | "dark" {
  if (m !== "auto") return m;
  const h = new Date().getHours();
  return h >= 18 || h < 6 ? "dark" : "light";
}

export function ThemeButton({ className = "", iconClassName }: { className?: string; iconClassName?: string }) {
  const [mode, setMode] = useState<Mode>(() => {
    if (typeof window === "undefined") return "auto";
    try { return (JSON.parse(localStorage.getItem(KEY) ?? "{}").m as Mode) || "auto"; } catch { return "auto"; }
  });

  useEffect(() => {
    const apply = () => { document.documentElement.dataset.theme = resolve(mode); };
    apply();
    const t = setInterval(apply, 60_000); // an open screen flips at 18:00 on its own
    return () => clearInterval(t);
  }, [mode]);

  function cycle() {
    const m = NEXT[mode];
    setMode(m);
    try { localStorage.setItem(KEY, JSON.stringify({ m })); } catch { /* ignore */ }
    document.documentElement.dataset.theme = resolve(m);
  }

  return (
    <button type="button" onClick={cycle} className={className} aria-label={`โหมดการแสดงผล: ${LABEL[mode]} (กดเพื่อเปลี่ยน)`} suppressHydrationWarning>
      {iconClassName ? <span className={iconClassName} aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path className="theme-moon" d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
        <g className="theme-sun"><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></g>
      </svg></span> : <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path className="theme-moon" d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
        <g className="theme-sun"><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></g>
      </svg>}
      <span suppressHydrationWarning>ธีม: {LABEL[mode]}</span>
    </button>
  );
}
