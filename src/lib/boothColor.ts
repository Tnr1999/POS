/**
 * Each booth gets its own colour so a glance tells staff which booth a screen
 * belongs to. Picked from the queue prefix, so it never changes once set.
 * Every colour carries white text at 4.5:1 or better.
 */
const BY_PREFIX: Record<string, string> = { A: "#56653a", B: "#3d6264", C: "#6a4a6e", R: "#7a381f" };
const OTHERS = ["#7a4361", "#6e500e", "#35566b", "#5e4a73", "#3f5d4a"];

export function boothColor(prefix: string | null | undefined): string {
  const p = (prefix ?? "").trim().toUpperCase();
  if (BY_PREFIX[p]) return BY_PREFIX[p];
  if (!p) return BY_PREFIX.A;
  return OTHERS[p.charCodeAt(0) % OTHERS.length];
}

/** Inline style that sets the booth colour for everything inside. */
export const boothStyle = (prefix: string | null | undefined) => ({ "--color-booth": boothColor(prefix) }) as React.CSSProperties;
