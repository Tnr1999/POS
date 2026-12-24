/**
 * The shop's day does not start at midnight: a night shift that runs past 00:00 is still the same day.
 * The ONE value, shared by the server (reports, closing, queue numbers) and the screens (offline ticket numbers, the date shown).
 */
export const DAY_STARTS_AT = 2;

/** The shop day (YYYY-MM-DD, Bangkok time UTC+7) an instant belongs to: 01:59 is still yesterday, 02:00 is the new day. */
export function shopDayOf(ms: number): string {
  return new Date(ms + (7 - DAY_STARTS_AT) * 3_600_000).toISOString().slice(0, 10);
}
