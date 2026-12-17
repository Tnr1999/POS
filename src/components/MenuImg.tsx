"use client";

import { useState } from "react";

/**
 * A dish photo that falls back to `fallback` (a food icon) when it cannot load. A picture that failed before the page
 * was hydrated never fires onError, so on attach we also look at the element itself (complete but no width = broken).
 */
export function MenuImg({ src, fallback, className, width, height, decoding, referrerPolicy }: {
  src: string | null | undefined;
  fallback: React.ReactNode;
  className?: string;
  width: number;
  height: number;
  decoding?: "async" | "auto" | "sync";
  referrerPolicy?: React.HTMLAttributeReferrerPolicy;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || broken === src) return <>{fallback}</>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src} alt="" width={width} height={height} loading="lazy" decoding={decoding} referrerPolicy={referrerPolicy} className={className}
      ref={(el) => { if (el && el.complete && el.naturalWidth === 0) setBroken(src); }}
      onError={() => setBroken(src)}
    />
  );
}
