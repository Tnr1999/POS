"use client";

import { useState } from "react";

export function CopyButton({ text, label = "คัดลอกลิงก์" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        } catch {
          window.prompt("คัดลอกลิงก์นี้", text);
        }
      }}
    >
      {done ? "คัดลอกแล้ว ✓" : label}
    </button>
  );
}
