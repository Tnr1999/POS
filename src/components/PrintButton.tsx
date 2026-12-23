"use client";

import { useEffect } from "react";
import { IconPrint } from "@/components/icons";

export function PrintButton({ auto }: { auto: boolean }) {
  useEffect(() => {
    if (auto) {
      const t = setTimeout(() => window.print(), 300); // let fonts settle first
      return () => clearTimeout(t);
    }
  }, [auto]);
  return (
    <button className="btn btn-lg" onClick={() => window.print()}>
      <IconPrint width={20} height={20} /> พิมพ์
    </button>
  );
}
