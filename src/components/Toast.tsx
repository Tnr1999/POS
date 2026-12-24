"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";

type Kind = "ok" | "error";
type Action = { label: string; run: () => void; /** stay on screen until the button is tapped */ keep?: boolean };
type Item = { id: number; text: string; kind: Kind; action?: Action };
const Ctx = createContext<(text: string, kind?: Kind, action?: Action) => void>(() => {});

export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const seq = useRef(0);
  const push = useCallback((text: string, kind: Kind = "ok", action?: Action) => {
    const id = ++seq.current;
    setItems((xs) => { const all = [...xs, { id, text, kind, action }]; while (all.length > 3) { const i = all.findIndex((x) => !x.action?.keep); all.splice(i < 0 ? 0 : i, 1); } return all; }); // a message that must be acknowledged is the last one pushed out
    if (!action?.keep) setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), kind === "error" ? 5000 : action ? 5000 : 2600);
  }, []);

  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="no-print pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-3" role="status" aria-live="polite">
        {items.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex max-w-md items-center rounded-xl border px-4 py-2.5 text-[.95rem] font-bold ${
              t.kind === "error" ? "border-chili bg-chili-wash text-chili-deep" : "border-bd bg-ink text-paper"
            }`}
          >
            <span>{t.text}</span>
            {t.action && <button type="button" className="ml-4 min-h-9 font-bold text-brand-deep" onClick={() => { t.action?.run(); setItems((xs) => xs.filter((x) => x.id !== t.id)); }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
