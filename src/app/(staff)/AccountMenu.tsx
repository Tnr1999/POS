"use client";

import { letterOf } from "@/lib/letter";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { logoutAction } from "@/app/login/actions";
import { IconLogout, IconSwap } from "@/components/icons";
import { ThemeButton } from "@/components/ThemeButton";

/**
 * The one place for "who am I": theme, sign out and (phones, owners/all-area staff) switching area.
 * Opens upward from the rail on tablets/desktops and downward from the top bar on phones.
 */
export function AccountMenu({ name, roleLabel, otherArea, placement }: { name: string; roleLabel: string; otherArea: { href: string; label: string } | null; placement: "rail" | "top" }) {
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
  return (
    <div ref={box} className={`relative ${rail ? "w-full" : ""}`}>
      <button
        ref={btn}
        type="button"
        onClick={() => {
          if (rail && box.current) { const r = box.current.getBoundingClientRect(); setPos({ left: Math.max(8, r.left + 4), bottom: Math.max(8, window.innerHeight - r.top + 8) }); }
          setOpen((o) => !o);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`บัญชี ${name}`}
        className={rail
          ? "group flex w-full flex-col items-center gap-0.5 rounded-2xl py-1 text-[0.75rem] font-medium text-ink-soft hover:text-ink min-[1200px]:flex-row min-[1200px]:gap-3 min-[1200px]:px-2 min-[1200px]:text-[0.9375rem]"
          : "flex h-11 items-center gap-2 rounded-full border border-line bg-slip pl-1 pr-3 text-sm font-medium"}
      >
        <span aria-hidden="true" className={`display grid place-items-center rounded-full bg-sun font-semibold text-onsun ${rail ? "h-11 w-11 text-lg lowh:h-9 lowh:w-9 lowh:text-base" : "h-9 w-9"}`}>{initial}</span>
        <span className={rail ? "min-w-0 truncate" : ""}>{rail ? <><span className="min-[1200px]:hidden">บัญชี</span><span className="hidden min-[1200px]:inline">{name}</span></> : name}</span>
      </button>
      {open && (
        <div role="menu" aria-label="บัญชี" style={rail && pos ? { left: pos.left, bottom: pos.bottom } : undefined} className={`z-[70] w-64 max-w-[calc(100vw-1rem)] rounded-2xl border border-line bg-slip p-2 text-ink shadow-[var(--shadow-overlay)] ${rail ? "fixed" : "absolute right-0 top-full mt-2"}`}>
          <p className="px-3 py-2"><span className="block font-semibold">{name}</span>{name !== roleLabel && <span className="text-sm text-ink-faint">{roleLabel}</span>}</p>
          <ThemeButton className="btn btn-quiet w-full !justify-start" />
          {otherArea && !rail && (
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
