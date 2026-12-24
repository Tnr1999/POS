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

/** Spoken when the device has no Thai voice: short English words every device voice can read. */
export const SAY_EN: Record<Station, string> = { KITCHEN: "Kitchen order", BAR: "Bar order" };
export function kindsFor(fresh: { station: Station }[], tab: StationFilter): Station[] {
  return (["KITCHEN", "BAR"] as const).filter((k) => (tab === "ALL" || tab === k) && fresh.some((i) => i.station === k));
}

export const STATION_KEY = "pos-kitchen-station";
export const readStation = (raw: string | null): StationFilter => (raw === "KITCHEN" || raw === "BAR" ? raw : "ALL");

export const SOUND_KEY = "pos-kitchen-sound";
export const readSound = (raw: string | null) => raw === "1";
