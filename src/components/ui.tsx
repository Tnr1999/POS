import type { CSSProperties, ReactNode } from "react";

/**
 * Shared page-level pieces. Every screen is PageContainer > PageHeader > Section(s); nothing sizes
 * its own page, so widths and gutters are identical everywhere. Server-safe (no state).
 */

/**
 * Page widths. From 1440px: tool screens (`tool`) fill the screen; document pages sit against the rail, not centred
 * (`doc` 960px, `form` 720px, `report` 1600px, `wide` unbounded). Below 1440px they are all as before.
 */
const WIDTH = {
  sm: "max-w-xl", md: "max-w-3xl", lg: "max-w-5xl", xl: "max-w-7xl",
  tool: "max-w-7xl 2xl:max-w-none",
  wide: "max-w-7xl 2xl:mx-0 2xl:max-w-none",
  doc: "max-w-7xl 2xl:mx-0 2xl:max-w-[64rem]",
  form: "max-w-7xl 2xl:mx-0 2xl:max-w-[49rem]",
  report: "max-w-5xl lg:mx-0 lg:max-w-none 2xl:mx-0 2xl:max-w-[104rem]",
} as const;

/** The standard page body: centred, one gutter size, room for the bottom bar handled by the shell. */
export function PageContainer({ width = "md", style, className = "", children }: { width?: keyof typeof WIDTH; style?: CSSProperties; className?: string; children: ReactNode }) {
  return <main className={`mx-auto ${WIDTH[width]} px-4 py-6 md:px-8 md:py-8 ${className}`} style={style}>{children}</main>;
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
      {icon && <span className="text-ink-faint [&>svg]:h-8 [&>svg]:w-8" aria-hidden="true">{icon}</span>}
      <p className="font-semibold text-ink">{title}</p>
      {hint && <p className="hint max-w-sm text-sm">{hint}</p>}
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
