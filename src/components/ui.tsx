import type { CSSProperties, ReactNode } from "react";

/**
 * Shared page-level pieces. Every screen is PageContainer > PageHeader > Section(s); nothing sizes
 * its own page, so widths and gutters are identical everywhere. Server-safe (no state).
 */

const WIDTH = { sm: "max-w-xl", md: "max-w-3xl", lg: "max-w-5xl", xl: "max-w-7xl" } as const;

/** The standard page body: centred, one gutter size, room for the bottom bar handled by the shell. */
export function PageContainer({ width = "md", style, children }: { width?: keyof typeof WIDTH; style?: CSSProperties; children: ReactNode }) {
  return <main className={`mx-auto ${WIDTH[width]} px-4 py-6 md:px-8 md:py-8`} style={style}>{children}</main>;
}

export type Tone = "neutral" | "ok" | "warn" | "danger" | "info" | "brand" | "sun";
const TONE: Record<Tone, string> = { neutral: "", ok: "badge-ok", warn: "badge-warn", danger: "badge-danger", info: "badge-info", brand: "badge-brand", sun: "badge-sun" };

/** A status pill. Always carries a word, never colour alone. */
export function Badge({ tone = "neutral", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={`badge ${TONE[tone]} ${className}`}>{children}</span>;
}

/** A flat white surface with a hairline border. Use `as="section"`/`"li"` for the right element. */
export function Card({ as: As = "div", className = "", children }: { as?: "div" | "section" | "li" | "article"; className?: string; children: ReactNode }) {
  return <As className={`card ${className}`}>{children}</As>;
}

/** Nothing here yet: say what this place is for and, when there is one, the next action. */
export function EmptyState({ icon, title, hint, action }: { icon?: ReactNode; title: string; hint?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon && <span className="grid h-12 w-12 place-items-center rounded-2xl bg-paper-deep text-ink-soft" aria-hidden="true">{icon}</span>}
      <p className="font-semibold text-ink">{title}</p>
      {hint && <p className="hint max-w-sm">{hint}</p>}
      {action}
    </div>
  );
}

/** Label + control + helper/error, wired together for screen readers. */
export function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {children}
      {hint && !error && <p className="hint mt-1" id={`${id}-hint`}>{hint}</p>}
      {error && <p className="mt-1 text-sm font-semibold text-chili-deep" id={`${id}-err`} role="alert">{error}</p>}
    </div>
  );
}

/** A table that scrolls sideways inside its card on a phone instead of squeezing the columns. */
export function DataTable({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <div className="card overflow-x-auto p-2">
      <table className="tbl"><caption className="sr-only">{caption}</caption>{children}</table>
    </div>
  );
}
