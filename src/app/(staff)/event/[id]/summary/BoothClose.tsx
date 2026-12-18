"use client";

import { CashClosePanel, type CloseRow } from "@/components/CashClose";
import { saveCloseAction } from "../../actions";

export type { CloseRow };

/** Closing count of one booth's drawer: the shared panel, wired to the booth's own action. */
export function BoothClosePanel({ boothId, cashSales, closes, today }: { boothId: string; cashSales: number; closes: CloseRow[]; today: string }) {
  return <CashClosePanel save={(v) => saveCloseAction({ boothId, ...v })} cashSales={cashSales} closes={closes} today={today} what="บูธ" />;
}
