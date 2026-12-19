"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

type Versioned = { v?: string };

/**
 * Polls `url` for fresh data, built for a bad connection and a long shift:
 *  - sleeps while the tab is hidden and refreshes the moment it is shown again;
 *  - sends the last version it saw, so the server can answer "unchanged" cheaply;
 *  - every request has a timeout, and only one is ever in flight;
 *  - backs off after failures (up to 8x) and reports `stale` so the UI can say so;
 *  - an optional `merge(prev, next)` lets a screen keep what a slim answer left out;
 *  - `refresh()` forces a full re-read (call it right after a mutation).
 */
export function useLive<T extends Versioned>(url: string, initial: T, intervalMs = 4000, merge?: (prev: T, next: T) => T, onReplaced?: () => void | Promise<void>) {
  const [data, setData] = useState<T>(initial);
  const [stale, setStale] = useState(false);
  const version = useRef<string | undefined>(initial.v);
  const failures = useRef(0);
  const inflight = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const alive = useRef(true);
  const router = useRouter();
  const replaced = useRef(onReplaced);
  useEffect(() => { replaced.current = onReplaced; });

  const run = useCallback(
    async (force = false) => {
      if (inflight.current) {
        if (!force) return;
        inflight.current.abort();
      }
      const ac = new AbortController();
      inflight.current = ac;
      let timedOut = false;
      const t = setTimeout(() => { timedOut = true; ac.abort(); }, 8000);
      try {
        const sep = url.includes("?") ? "&" : "?";
        const res = await fetch(`${url}${sep}v=${force ? "" : (version.current ?? "")}`, { cache: "no-store", signal: ac.signal });
        if (res.status === 401) {
          router.push("/login"); // session expired
          return;
        }
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as T & { unchanged?: boolean; replaced?: boolean };
        if (body.replaced) {
          // This person signed in on another device: let the screen finish what it owes first (e.g. send offline sales), then go to login.
          alive.current = false;
          await replaced.current?.();
          router.push("/login?reason=moved");
          return;
        }
        if (!alive.current) return;
        failures.current = 0;
        setStale(false);
        if (!body.unchanged) {
          version.current = body.v;
          setData((prev) => (merge ? merge(prev, body) : body));
        }
      } catch {
        // An abort we caused by forcing a newer request is not a failure.
        if (ac.signal.aborted && !timedOut) return;
        failures.current += 1;
        if (alive.current) setStale(true);
      } finally {
        clearTimeout(t);
        if (inflight.current === ac) inflight.current = null;
      }
    },
    [url, router, merge], // `merge` must be a stable function (declared outside the component)
  );

  useEffect(() => {
    alive.current = true;
    const loop = async () => {
      if (document.visibilityState === "visible" && navigator.onLine) await run();
      timer.current = setTimeout(loop, intervalMs * 2 ** Math.min(failures.current, 3));
    };
    const wake = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(timer.current);
      void loop();
    };
    timer.current = setTimeout(loop, intervalMs);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    window.addEventListener("focus", wake);
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
      inflight.current?.abort();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("focus", wake);
    };
  }, [run, intervalMs]);

  const refresh = useCallback(() => run(true), [run]);
  return { data, stale, refresh };
}
