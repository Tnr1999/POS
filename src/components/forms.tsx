"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";

export type ActionState = { ok: boolean; error?: string; message?: string };
export const idle: ActionState = { ok: false };

export function SubmitButton({ children, className = "btn btn-brand", pendingText = "กำลังบันทึก…", disabled }: { children: React.ReactNode; className?: string; pendingText?: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending || disabled} aria-busy={pending}>
      {pending ? pendingText : children}
    </button>
  );
}

/**
 * A <form> wired to a server action that returns {ok, error}. Shows the error
 * inline and a toast on success; the browser keeps what was typed on error.
 */
export function ActionForm({
  action, children, className, resetOnSuccess, successText, onSuccess,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  successText?: string;
  /** called once after each successful save (e.g. to close the sheet the form is in) */
  onSuccess?: () => void;
}) {
  const sent = useRef<FormData | null>(null);
  const [state, formAction] = useActionState(async (prev: ActionState, fd: FormData) => { sent.current = fd; return action(prev, fd); }, idle);
  const toast = useToast();
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) {
      toast(state.message ?? successText ?? "บันทึกแล้ว");
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.();
    }
    // React 19 clears an uncontrolled form once its action finishes. Put back what was typed (a failed save must not lose the fields, and a saved
    // edit must not flash the old values) unless this form is meant to start over after a save.
    const fd = sent.current;
    const form = ref.current;
    if (fd && form && !(state.ok && resetOnSuccess)) {
      const put = () => {
        for (const el of Array.from(form.elements) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]) {
          if (!el.name || el.type === "hidden" || el.type === "file" || el.type === "submit" || el.type === "button") continue;
          const v = fd.getAll(el.name);
          if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) el.checked = v.includes(el.value);
          else if (v.length) el.value = String(v[0]);
        }
      };
      put();
      setTimeout(put, 0);
    }
    // state objects are new on every submit, so this runs once per result
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <form action={formAction} className={className} ref={ref}>
      {children}
      {state.error && <p role="alert" className="mt-2 text-sm font-semibold text-chili-deep">{state.error}</p>}
    </form>
  );
}

/** A destructive action that always asks first, naming what will happen. */
export function ConfirmButton({
  label, title, message, confirmLabel, onConfirm, className = "btn btn-sm", disabled, ariaLabel,
}: {
  label: React.ReactNode;
  /** accessible name when the label is only an icon */
  ariaLabel?: string;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => Promise<ActionState | void>;
  className?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  return (
    <>
      <button type="button" className={className} disabled={disabled} aria-label={ariaLabel} onClick={() => { setError(null); setOpen(true); }}>
        {label}
      </button>
      <Sheet
        open={open}
        onClose={() => !pending && setOpen(false)}
        title={title}
        footer={
          <div className="flex gap-3">
            <button type="button" className="btn btn-lg flex-1" onClick={() => setOpen(false)} disabled={pending}>ไม่ทำ</button>
            <button
              type="button"
              className="btn btn-danger-solid btn-lg flex-1"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await onConfirm();
                  if (r && !r.ok) { setError(r.error ?? "ทำรายการไม่สำเร็จ"); return; }
                  setOpen(false);
                  toast(r?.message ?? "เรียบร้อย");
                })
              }
            >
              {pending ? "กำลังทำ…" : confirmLabel}
            </button>
          </div>
        }
      >
        <p>{message}</p>
        {error && <p role="alert" className="mt-3 font-bold text-chili-deep">{error}</p>}
      </Sheet>
    </>
  );
}
