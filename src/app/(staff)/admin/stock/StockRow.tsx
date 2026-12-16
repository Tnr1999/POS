"use client";

import { ActionForm } from "@/components/forms";
import { useFormStatus } from "react-dom";
import { stockAction } from "../actions";

function Btn({ mode, children }: { mode: "RESTOCK" | "ADJUST"; children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return <button type="submit" name="mode" value={mode} className="btn btn-sm" disabled={pending}>{children}</button>;
}

export function StockRow({ item }: { item: { id: string; name: string; stock: number; active: boolean } }) {
  const low = item.stock <= 3;
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className={item.active ? "" : "text-ink-faint line-through"}>{item.name}</p>
          <p className={`num display text-2xl leading-none ${item.stock === 0 ? "text-chili" : low ? "text-mustard" : ""}`}>
            {item.stock} <span className="text-sm font-normal text-ink-faint">{item.stock === 0 ? "หมดแล้ว" : low ? "ใกล้หมด" : "คงเหลือ"}</span>
          </p>
        </div>
        <ActionForm action={stockAction} className="flex items-center gap-2" resetOnSuccess>
          <input type="hidden" name="menuItemId" value={item.id} />
          <label className="sr-only" htmlFor={`sv-${item.id}`}>จำนวน</label>
          <input id={`sv-${item.id}`} name="value" className="field num !min-h-10 w-24" inputMode="numeric" placeholder="จำนวน" required />
          <Btn mode="RESTOCK">เติม +</Btn>
          <Btn mode="ADJUST">นับได้ =</Btn>
        </ActionForm>
      </div>
    </li>
  );
}
