"use client";

import { useEffect } from "react";

/**
 * Mounted once. Every element with class `hscroll` (a sideways strip of pills or tabs) gets, without a visible scrollbar:
 * the mouse wheel scrolls it sideways, a mouse can drag it, and a soft fade shows on the side that has more
 * (`data-l` / `data-r`, styled in globals.css). Touch scrolling is left to the browser.
 */
export function HScrollEnhancer() {
  useEffect(() => {
    const strips = () => document.querySelectorAll<HTMLElement>(".hscroll");
    const mark = (el: HTMLElement) => {
      el.dataset.l = el.scrollLeft > 1 ? "1" : "0";
      el.dataset.r = el.scrollLeft + el.clientWidth < el.scrollWidth - 1 ? "1" : "0";
    };
    const markAll = () => strips().forEach(mark);

    let raf = 0;
    const later = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(markAll); };

    const onScroll = (e: Event) => { const t = e.target; if (t instanceof HTMLElement && t.classList.contains("hscroll")) mark(t); };
    const onWheel = (e: WheelEvent) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>(".hscroll");
      if (!el || el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      const max = el.scrollWidth - el.clientWidth;
      if ((e.deltaY < 0 && el.scrollLeft <= 0) || (e.deltaY > 0 && el.scrollLeft >= max)) return; // at an end: let the page scroll
      el.scrollLeft += e.deltaY;
      e.preventDefault();
    };

    let drag: { el: HTMLElement; x: number; left: number; moved: boolean } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>(".hscroll");
      if (el && el.scrollWidth > el.clientWidth) drag = { el, x: e.clientX, left: el.scrollLeft, moved: false };
    };
    const onMove = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 5) drag.moved = true;
      if (drag.moved) drag.el.scrollLeft = drag.left - dx;
    };
    const onUp = () => { if (drag?.moved) { const d = drag; setTimeout(() => { if (drag === d) drag = null; }, 0); } else drag = null; };
    // a drag must not end in a click on whatever pill the mouse was released over
    const onClick = (e: MouseEvent) => { if (drag?.moved) { e.preventDefault(); e.stopPropagation(); drag = null; } };

    markAll();
    const mo = new MutationObserver(later);
    mo.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("scroll", onScroll, true);
    document.addEventListener("wheel", onWheel, { passive: false });
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("click", onClick, true);
    window.addEventListener("resize", later);
    return () => {
      cancelAnimationFrame(raf);
      mo.disconnect();
      document.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("wheel", onWheel);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("resize", later);
    };
  }, []);
  return null;
}
