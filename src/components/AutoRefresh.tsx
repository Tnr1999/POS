"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Keeps a server-rendered page current while it stays open. Every `intervalMs` (only while the tab is visible and online) it asks `url`
 * for a tiny version string and re-renders the page ONLY when that differs from `v` (the version the page was rendered with).
 * On a bad connection it backs off; it never polls a hidden tab; it checks at once when the tab comes back.
 */
export function AutoRefresh({ url, v, intervalMs = 20000 }: { url: string; v: string; intervalMs?: number }) {
  const router = useRouter();
  const known = useRef(v);
  const failures = useRef(0);
  // the page was re-rendered (new `v` from the server): that is now the version we hold
  useEffect(() => { known.current = v; }, [v]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const check = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 8000);
      try {
        const res = await fetch(url, { cache: "no-store", signal: ac.signal });
        if (res.status === 401) { router.push("/login"); stopped = true; return; }
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { v?: string };
        failures.current = 0;
        if (body.v && body.v !== known.current) {
          known.current = body.v;
          router.refresh();
        }
      } catch {
        failures.current += 1;
      } finally {
        clearTimeout(t);
      }
    };
    const loop = async () => {
      await check();
      if (!stopped) timer = setTimeout(loop, intervalMs * 2 ** Math.min(failures.current, 3));
    };
    const wake = () => { if (document.visibilityState === "visible") { clearTimeout(timer); void loop(); } };
    timer = setTimeout(loop, intervalMs);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", wake); window.removeEventListener("online", wake); };
  }, [url, intervalMs, router]);

  return null;
}
