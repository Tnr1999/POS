import Link from "next/link";
import { IconChevronLeft } from "./icons";

/**
 * Top of every owner/admin page: an optional "back" crumb, the title, a one-line hint and
 * actions on the right. Keeps all management pages looking and behaving the same.
 */
export function PageHeader({ title, hint, back, actions, icon }: {
  title: string; hint?: React.ReactNode; back?: { href: string; label: string }; actions?: React.ReactNode; icon?: React.ReactNode;
}) {
  return (
    <header className="mb-6">
      {back && (
        <Link href={back.href} className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-ink-soft hover:text-ink">
          <IconChevronLeft width={18} height={18} aria-hidden="true" /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {icon && <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand text-onbrand" aria-hidden="true">{icon}</span>}
        <h1 className="mr-auto text-2xl font-semibold md:text-3xl">{title}</h1>
        {actions}
      </div>
      {hint && <p className="mt-2 max-w-2xl text-ink-soft">{hint}</p>}
    </header>
  );
}

/** A titled block inside a page. */
export function Section({ title, aside, children, className = "" }: { title?: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`mt-8 ${className}`}>
      {(title || aside) && (
        <div className="mb-3 flex items-center gap-3">
          {title && <h2 className="mr-auto text-lg font-semibold">{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}
