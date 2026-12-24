/** Rules for a booth sale whose answer never came back (see BoothPos): kept apart so they can be tested. */
export type Pending<S> = { fp: string; id: string; snap: S };

/** A bill is taken out of the cart once per submission id, however many times we hear "it was booked". */
export function claimOnce(handled: Set<string>, id: string): boolean {
  if (handled.has(id)) return false;
  handled.add(id);
  return true;
}

/** The id for a bill about to be sent: the unsettled one when it is the very same cart, otherwise a fresh one. */
export function idFor<S>(cur: Pending<S> | null, fp: string, fresh: () => string): string {
  return cur && cur.fp === fp ? cur.id : fresh();
}

/** The cart was cleared while a sale was unsettled: it stops belonging to the cart (a new, identical order must never reuse its id). */
export type Orphan<S> = { id: string; fp: string; snap: S; at: number };
export function orphan<S>(cur: Pending<S> | null, orphans: Orphan<S>[], now = Date.now()): { cur: null; orphans: Orphan<S>[] } {
  return { cur: null, orphans: cur ? [...orphans, { id: cur.id, fp: cur.fp, snap: cur.snap, at: now }] : orphans };
}

/**
 * A bill is known to be booked. What to do with what this tab stored (sessionStorage, raw JSON strings):
 *  - the stored pending sale is that bill -> forget it (orphans stay, minus this bill) and take the bill's lines out of the stored cart;
 *  - the stored pending sale is another one (or none) -> the stored cart belongs to the next customer: touch nothing there,
 *    only drop this bill from the stored orphans.
 * Returns the new raw value for each key: a string to write, null to remove, undefined to leave as it is.
 */
export function forgetBooked<L>(
  pendRaw: string | null, cartRaw: string | null, id: string, lines: L,
  stripCart: (cart: unknown, lines: L) => unknown, hasItems: (cart: unknown) => boolean,
): { pend: string | null | undefined; cart: string | null | undefined } {
  let pend: string | null | undefined, cart: string | null | undefined;
  let p: { cur?: { id?: string } | null; orphans?: { id: string }[] } | null = null;
  try { p = pendRaw ? JSON.parse(pendRaw) : null; } catch { p = null; }
  if (!p) return { pend, cart };
  const rest = (p.orphans ?? []).filter((o) => o.id !== id);
  const mine = p.cur?.id === id;
  if (mine || rest.length !== (p.orphans ?? []).length) {
    const next = { cur: mine ? null : p.cur ?? null, orphans: rest };
    pend = next.cur || next.orphans.length ? JSON.stringify(next) : null;
  }
  if (mine && cartRaw) {
    try { const n = stripCart(JSON.parse(cartRaw), lines); cart = hasItems(n) ? JSON.stringify(n) : null; } catch { /* keep the stored cart */ }
  }
  return { pend, cart };
}
