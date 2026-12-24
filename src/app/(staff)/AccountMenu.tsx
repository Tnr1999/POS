"use client";

import { letterOf } from "@/lib/letter";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { logoutAction } from "@/app/login/actions";
import { IconLogout, IconSwap, IconUser } from "@/components/icons";
import { ThemeButton } from "@/components/ThemeButton";

/**
 * The one place for "who am I": theme, sign out and (phones, owners/all-area staff) switching area.
 * Opens upward from the rail on tablets/desktops and downward from the top bar on phones.
 */
export function AccountMenu({ name, roleLabel, otherArea, placement, links = [], on = false }: { /** the page being viewed is one of the screens that live in this menu (manage, reports) */ on?: boolean; name: string; roleLabel: string; otherArea: { href: string; label: string } | null; placement: "rail" | "top" | "tab"; /** screens that are not on the phone bar (phone menu only) */ links?: { href: string; label: string; icon: React.ReactNode; stock?: number }[] }) {
  const [open, setOpen] = useState(false);
  // Rail menu: the rail is narrow and scrolls, so the menu is placed with `fixed` from the button's position instead of inside it.
  const [pos, setPos] = useState<{ left: number; bottom: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const close = (refocus: boolean) => { setOpen(false); if (refocus) btn.current?.focus(); };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(true); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const initial = letterOf(name).toUpperCase();
  const rail = placement === "rail";
  const tab = placement === "tab";
  const top = placement === "top";
  const floating = rail || tab;
  return (
    <div ref={box} className={`relative ${rail ? "w-full" : tab ? "min-w-0 flex-1" : ""}`}>
      <button
        ref={btn}
        type="button"
        onClick={() => {
          if (floating && box.current) { const r = box.current.getBoundingClientRect(); setPos({ left: Math.max(8, Math.min(r.left + 4, window.innerWidth - 264)), bottom: Math.max(8, window.innerHeight - r.top + 8) }); }
          setOpen((o) => !o);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`บัญชี ${name}`}
        className={tab
          ? `relative flex h-14 w-full min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-2xl text-xs ${on ? "font-bold text-ink" : "font-medium text-ink-soft"}`
          : rail
          ? "group flex w-full flex-col items-center gap-1 rounded-2xl px-1 py-2.5 text-[0.75rem] font-medium leading-[1.3] text-ink-soft hover:text-ink short:max-lg:py-0"
          : top ? "grid h-10 w-10 place-items-center rounded-full bg-paper-deep text-sm font-bold text-ink-soft"
          : "flex h-11 items-center gap-2 rounded-full border border-line bg-slip pl-1 pr-3 text-sm font-medium"}
      >
        {tab && on && <span aria-hidden="true" className="absolute left-1/2 top-0 h-[3px] w-8 -translate-x-1/2 rounded-b-full bg-ink" />}
        {top ? <span aria-hidden="true">{initial}</span> : floating ? <span aria-hidden="true" className={rail ? "grid h-7 w-7 place-items-center" : ""}><IconUser /></span> : <span aria-hidden="true" className="display grid h-9 w-9 place-items-center rounded-full bg-brand font-semibold text-onbrand">{initial}</span>}
        {!top && <span className={rail ? "min-w-0 truncate short:max-lg:sr-only" : ""}>{floating ? "ฉัน" : name}</span>}
      </button>
      {open && (
        <div role="menu" aria-label="บัญชี" style={floating && pos ? { left: pos.left, bottom: pos.bottom } : undefined} className={`z-[70] w-64 max-w-[calc(100vw-1rem)] rounded-2xl border border-line bg-slip p-2 text-ink shadow-[var(--shadow-overlay)] ${floating ? "fixed" : "absolute right-0 top-full mt-2"}`}>
          <p className="px-3 py-2"><span className="block font-semibold">{name}</span>{name !== roleLabel && <span className="text-sm text-ink-faint">{roleLabel}</span>}</p>
          <ThemeButton className="btn btn-quiet w-full !justify-start" />
          {tab && links.map((l) => (
            <Link key={l.href} href={l.href} role="menuitem" className="btn btn-quiet w-full !justify-start" onClick={() => close(false)}>{l.icon} {l.label}{l.stock ? <span className="num ml-auto rounded-full bg-[#d32f2f] px-2 text-xs font-bold text-white">{l.stock}</span> : null}</Link>
          ))}
          {otherArea && (
            <Link href={otherArea.href} role="menuitem" className="btn btn-quiet w-full !justify-start" onClick={() => close(false)}>
              <IconSwap width={20} height={20} aria-hidden="true" /> {otherArea.label}
            </Link>
          )}
          <form action={logoutAction}>
            <button role="menuitem" className="btn btn-quiet w-full !justify-start hover:!text-chili-deep"><IconLogout width={20} height={20} aria-hidden="true" /> ออกจากระบบ</button>
          </form>
        </div>
      )}
    </div>
  );
}
