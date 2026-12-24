import Link from "next/link";
import { IconChevronLeft } from "./icons";

/**
 * Top of every owner/admin page: an optional "back" crumb, the title, a one-line hint and
 * actions on the right. Keeps all management pages looking and behaving the same.
 */
export function PageHeader({ title, hint, back, actions, lead, quiet }: {
  /** the top bar already names the page: keep the heading for screen readers only */ quiet?: boolean;
  /** a mark to the left of the title (e.g. the booth box) */ lead?: React.ReactNode; title: string; hint?: React.ReactNode; back?: { href: string; label: string }; actions?: React.ReactNode;
}) {
  return (
    <header className={quiet ? "sr-only" : "mb-4"}>
      {back && (
        <Link href={back.href} className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-ink-soft hover:text-ink">
          <IconChevronLeft width={18} height={18} aria-hidden="true" /> {back.label}
        </Link>
      )}
      <div className="flex items-center gap-3">
        {lead}
        <h1 className="mr-auto min-w-0 truncate text-2xl font-semibold md:text-3xl">{title}</h1>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {hint && <p className="mt-1 max-w-2xl text-ink-soft">{hint}</p>}
    </header>
  );
}

/** A titled block inside a page. */
export function Section({ title, aside, children, className = "", compact }: { title?: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode; className?: string; /** smaller heading, for repeated groups (menu groups) */ compact?: boolean }) {
  return (
    <section className={`mt-6 ${className}`}>
      {(title || aside) && (
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          {title && <h2 className={`mr-auto shrink-0 whitespace-nowrap font-semibold ${compact ? "text-base" : "text-lg"}`}>{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}
