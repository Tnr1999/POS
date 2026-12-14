/**
 * Tiny fixed-window limiter. State lives in this server instance's memory, so
 * on serverless it is best-effort (each warm instance counts separately) - it
 * slows down password guessing and order spam, it is not a hard guarantee.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function hit(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
  }
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  b.count += 1;
  return b.count <= limit;
}

export function resetLimit(key: string): void {
  buckets.delete(key);
}
