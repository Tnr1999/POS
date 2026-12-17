"use client";

import { createContext, createElement, useContext, useSyncExternalStore, type ReactNode } from "react";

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
const SeedContext = createContext(0);

/**
 * Wrap a screen in this with the server's clock (`Date.now()` taken while rendering on the server). The server
 * render and the hydration pass both start from that same instant, so "ช้าแล้ว" / "รอ 12 นาที" are right in the
 * first HTML and nothing flickers; the device's own clock takes over right after mount.
 */
export function NowSeed({ at, children }: { at: number; children: ReactNode }) {
  return createElement(SeedContext.Provider, { value: at }, children);
}

/** Re-renders every 30 s so "12 นาที" labels stay current without refetching. */
export function useNow(): number {
  const seed = useContext(SeedContext);
  return useSyncExternalStore(subscribe, getSnapshot, () => seed);
}
