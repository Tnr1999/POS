"use client";

import { useEffect } from "react";
import { boothColor } from "@/lib/boothColor";

/** Paints the whole screen (rail included) in this booth's colour while it is open. */
export function BoothTint({ prefix }: { prefix: string }) {
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--color-booth", boothColor(prefix));
    return () => { root.style.removeProperty("--color-booth"); };
  }, [prefix]);
  return null;
}
