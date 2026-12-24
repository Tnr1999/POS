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
