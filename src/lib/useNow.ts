"use client";

import { useEffect, useState } from "react";

/** Re-renders every `ms` so "12 นาที" labels stay current without refetching. */
export function useNow(ms = 30000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
