"use client";

import { shortDay } from "@/lib/time";
import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { IconCalendar } from "@/components/icons";

/** "เลือกวันที่" pill; the two date fields live in a sheet so they never spill off a narrow screen. */
export function DatePick({ action, booth, from, to, max, active }: { action: string; booth?: string; from: string; to: string; max: string; active: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-[14px] border bg-slip px-4 text-[0.9375rem] font-bold ${active ? "border-brand" : "border-edge"}`} aria-pressed={active} onClick={() => setOpen(true)}>
        <IconCalendar width={18} height={18} aria-hidden="true" /> {active ? `${shortDay(from)} – ${shortDay(to)}` : "เลือกวันที่"}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="เลือกช่วงวันที่">
        <form action={action} className="grid gap-3 pb-2">
          {booth && <input type="hidden" name="booth" value={booth} />}
          <div><label className="label" htmlFor="from">ตั้งแต่</label><input id="from" name="from" type="date" className="field" defaultValue={from} max={max} /></div>
          <div><label className="label" htmlFor="to">ถึง</label><input id="to" name="to" type="date" className="field" defaultValue={to} max={max} /></div>
          <button className="btn btn-brand">ดูรายงาน</button>
        </form>
      </Sheet>
    </>
  );
}
