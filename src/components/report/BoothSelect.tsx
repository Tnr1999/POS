"use client";

import { useRouter } from "next/navigation";

/** Booth filter of the owner report: an outlined select that keeps the chosen period. */
export function BoothSelect({ value, options, hrefs }: { value: string; options: { value: string; label: string }[]; hrefs: Record<string, string> }) {
  const router = useRouter();
  return (
    <label className="relative inline-flex">
      <span className="sr-only">บูธ</span>
      <select
        value={value}
        onChange={(e) => router.push(hrefs[e.target.value] ?? "")}
        className="min-h-11 cursor-pointer appearance-none rounded-[14px] border border-edge bg-slip py-0 pl-4 pr-10 text-[0.9375rem] font-bold"
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <svg aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
    </label>
  );
}
