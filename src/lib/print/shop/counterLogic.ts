// Decisions of the counter printer, kept apart from the screen so they can be tested without a browser or a printer.

/** A slip asked for longer ago than this is not printed by itself any more: the "print the stuck ones" button puts it back. */
export const WINDOW_MS = 10 * 60_000;

type Row = { session: { askedAt: string | null; printedAt: string | null } | null };

/** Slips waiting to be printed: still in the 10-minute window (`pending`), or older and left for the button (`stuck`). */
export function waiting(tables: Row[], now: number): { pending: number; stuck: number; oldest: number | null } {
  let pending = 0, stuck = 0, oldest: number | null = null;
  for (const t of tables) {
    const s = t.session;
    if (!s?.askedAt || (s.printedAt && s.printedAt >= s.askedAt)) continue;
    const at = new Date(s.askedAt).getTime();
    if (now - at >= WINDOW_MS) stuck++;
    else { pending++; if (oldest === null || at < oldest) oldest = at; }
  }
  return { pending, stuck, oldest };
}

type Link = { connected: boolean; connectedName: string; savedName: string };

/** Back on a shop page: carry on printing only if THIS tab was switched on by the counter and the printer still connected is the one it chose (not the booth's). */
export function shouldResume(x: Link & { flagged: boolean }): boolean {
  return x.flagged && x.connected && x.savedName !== "" && x.connectedName === x.savedName;
}

/** Before each print: may this screen use the printer that is connected right now? */
export function printerState(x: Link & { on: boolean }): "off" | "offline" | "other" | "ok" {
  if (!x.on) return "off";
  if (!x.connected) return "offline";
  return x.connectedName === x.savedName ? "ok" : "other";
}

/** Ask the queue only when the printer may be used, a slip is waiting and the page is on screen. */
export function shouldClaim(x: { state: ReturnType<typeof printerState>; pending: number; visible: boolean }): boolean {
  return x.state === "ok" && x.pending > 0 && x.visible;
}

/** Read the board again on a page that is not the floor plan: only while this screen prints or a slip is known to be waiting. */
export function shouldPollBoard(x: { floorShown: boolean; on: boolean; pending: number; visible: boolean }): boolean {
  return !x.floorShown && x.visible && (x.on || x.pending > 0);
}

/** The strip on the other shop pages: a slip has been waiting a while (a phone that just opened a table does not show it for a few seconds). */
export const BANNER_AFTER_MS = 20_000;
export function showBanner(x: { floorShown: boolean; pending: number; stuck: number; oldest: number | null; now: number }): boolean {
  if (x.floorShown) return false;
  if (x.stuck > 0) return true;
  return x.pending > 0 && x.oldest !== null && x.now - x.oldest >= BANNER_AFTER_MS;
}
