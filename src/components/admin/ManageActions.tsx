"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

const none = () => () => {};
/** Puts a page's main buttons (add menu, add booth, receive stock) on the tab row of the "จัดการ" header. Until the slot exists they stay where they are. */
export function ManageActions({ children }: { children: React.ReactNode }) {
  const slot = useSyncExternalStore(none, () => document.getElementById("manage-actions"), () => null);
  return slot ? createPortal(children, slot) : <>{children}</>;
}
