"use client";

import { useEffect, useRef } from "react";
import { IconClose } from "./icons";

/**
 * Bottom sheet on a phone, centred modal on a tablet/desktop. Built on the
 * native <dialog>, which gives focus trapping, Esc-to-close and a backdrop for
 * free. Children are only mounted while open, so every open starts fresh.
 */
export function Sheet({
  open, onClose, title, children, footer, wide, full, side, page,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
  /** A big work surface (two panes): fills most of the screen and lets the children manage their own scrolling. */
  full?: boolean;
  /** On a short landscape phone: slides in from the right (≤360px) instead of rising from the bottom. */
  side?: boolean;
  /** A whole-screen page (e.g. checkout): covers the viewport at every width, no rounded corners. */
  page?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // Focus the sheet itself, not its first control: otherwise the close button opens with a heavy focus ring.
      if (!d.contains(document.activeElement) || document.activeElement?.getAttribute("aria-label") === "ปิด") d.focus({ preventScroll: true });
    }
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      className={`sheet ${wide ? "wide" : ""} ${full ? "full" : ""} ${side ? "side" : ""} ${page ? "page" : ""}`}
      onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      aria-label={typeof title === "string" ? title : undefined}
    >
      {open && (
        <>
          <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 short:py-1.5">
            <h2 className="text-xl">{title}</h2>
            <button type="button" className="btn btn-quiet !min-h-11 !w-11 !p-0" onClick={onClose} aria-label="ปิด">
              <IconClose />
            </button>
          </header>
          <div className={full ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 md:py-4"}>{children}</div>
          {footer && <footer className="safe-b border-t border-line bg-slip px-4 pt-3 short:pt-1.5">{footer}</footer>}
        </>
      )}
    </dialog>
  );
}
