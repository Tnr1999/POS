"use client";

import { useState } from "react";
import Link from "next/link";
import { IconArrowRight, IconTent } from "@/components/icons";
import { boothStyle } from "@/lib/boothColor";
import { Badge } from "@/components/ui";

type B = { id: string; name: string; prefix: string; items: number };

/** Pick a booth card, then one button to go in (the design: no second button on every card). */
export function BoothChoices({ booths }: { booths: B[] }) {
  const [sel, setSel] = useState<string | null>(booths[0]?.id ?? null);
  const chosen = booths.find((b) => b.id === sel);
  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" aria-label="บูธ">
        {booths.map((b) => (
          <li key={b.id} style={boothStyle(b.prefix)}>
            <button type="button" role="radio" aria-checked={sel === b.id} onClick={() => setSel(b.id)}
              className={`flex min-h-[9.5rem] w-full flex-col gap-1 rounded-[18px] bg-slip p-4 text-left transition-shadow duration-150 ${sel === b.id ? "shadow-[0_0_0_2px_var(--c,var(--color-brand))]" : "shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)] hover:shadow-[0_0_0_1px_var(--color-line-strong)]"}`}>
              <span className="flex w-full items-center justify-between"><IconTent width={24} height={24} aria-hidden="true" /><Badge tone="ok">เปิดขาย</Badge></span>
              <span className="mt-3 block text-[1.0625rem] font-bold leading-[1.45] [overflow-wrap:anywhere]">{b.name}</span>
              <span className="num text-sm text-ink-soft">{b.prefix ? `คิว ${b.prefix} · ` : ""}{b.items} เมนู</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="sticky bottom-[calc(var(--nav-h)+0.5rem)] z-10 mt-5 flex justify-end max-lg:rounded-2xl max-lg:bg-paper max-lg:py-2 lg:static">
        {chosen
          ? <Link href={`/event/${chosen.id}`} className="btn btn-brand btn-lg max-sm:w-full">เข้าบูธนี้ · {chosen.name} <IconArrowRight width={18} height={18} aria-hidden="true" /></Link>
          : <button type="button" className="btn btn-brand btn-lg" disabled>เลือกบูธก่อน</button>}
      </div>
    </>
  );
}
