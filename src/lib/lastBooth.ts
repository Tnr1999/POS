import { useSyncExternalStore } from "react";

/** The booth this device sold at last, so "สรุป" and the booth picker can jump straight back to it. */
const KEY = "pos-last-booth";
export type LastBooth = { id: string; name: string };

export function readLastBooth(): LastBooth | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return v && typeof v.id === "string" && typeof v.name === "string" ? v : null;
  } catch { return null; }
}

const listeners = new Set<() => void>();
export function rememberBooth(b: LastBooth) {
  try { localStorage.setItem(KEY, JSON.stringify(b)); } catch { /* private mode: nothing to remember */ }
  listeners.forEach((l) => l());
}

/** Stable string snapshot (an object would be a new reference every read and loop forever). */
function snapshot(): string { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } }
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => { listeners.delete(cb); window.removeEventListener("storage", cb); };
}

/** null on the server and on first paint, then the remembered booth. */
export function useLastBooth(): LastBooth | null {
  const raw = useSyncExternalStore(subscribe, snapshot, () => "");
  if (!raw) return null;
  try { const v = JSON.parse(raw); return v && typeof v.id === "string" && typeof v.name === "string" ? v : null; } catch { return null; }
}
