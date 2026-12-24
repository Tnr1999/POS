export type Station = "KITCHEN" | "BAR";
export type StationFilter = "ALL" | Station;

export const SAY: Record<Station, string> = { KITCHEN: "ครัวเข้าแล้ว", BAR: "เครื่องดื่มเข้าแล้ว" };

/** What to announce for newly arrived dishes: one phrase per kind, kitchen first, only the kinds this tab shows. */
export function phrasesFor(fresh: { station: Station }[], tab: StationFilter): string[] {
  const out: string[] = [];
  for (const k of ["KITCHEN", "BAR"] as const) {
    if ((tab === "ALL" || tab === k) && fresh.some((i) => i.station === k)) out.push(SAY[k]);
  }
  return out;
}

export const SOUND_KEY = "pos-kitchen-sound";
export const readSound = (raw: string | null) => raw === "1";
