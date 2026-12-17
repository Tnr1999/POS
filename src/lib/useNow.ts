"use client";

import { useSyncExternalStore } from "react";

let current = 0;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function subscribe(cb: () => void) {
  listeners.add(cb);
  current = Date.now(); // fresh the moment someone starts watching
  timer ??= setInterval(() => {
    current = Date.now();
    listeners.forEach((l) => l());
  }, 30000);
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && timer) { clearInterval(timer); timer = undefined; }
  };
}
const getSnapshot = () => (current ||= Date.now());
/** The server (and the hydration pass) render with 0, so the HTML matches; the real time arrives right after mount. */
const getServerSnapshot = () => 0;

/** Re-renders every 30 s so "12 นาที" labels stay current without refetching. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
