/**
 * Each booth gets its own colour so a glance tells staff which booth a screen
 * belongs to. Picked from the queue prefix, so it never changes once set.
 * Every colour carries white text at 4.5:1 or better.
 */
const BY_PREFIX: Record<string, string> = { A: "#14513a", B: "#1f4e9c", C: "#6b3fa0", R: "#0e6a73" };
const OTHERS = ["#8a3b62", "#7a5a10", "#2f5d7a", "#5d4a8c", "#225f52"];

export function boothColor(prefix: string | null | undefined): string {
  const p = (prefix ?? "").trim().toUpperCase();
  if (BY_PREFIX[p]) return BY_PREFIX[p];
  if (!p) return BY_PREFIX.A;
  return OTHERS[p.charCodeAt(0) % OTHERS.length];
}

/** Inline style that sets the booth colour for everything inside. */
export const boothStyle = (prefix: string | null | undefined) => ({ "--color-booth": boothColor(prefix) }) as React.CSSProperties;
