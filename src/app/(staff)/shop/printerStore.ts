"use client";

import { useSyncExternalStore } from "react";

export type St = { kind: "off" } | { kind: "ready" } | { kind: "working"; text: string } | { kind: "lost"; text: string; retryIn: number } | { kind: "bad"; text: string };
export type PrinterState = {
  on: boolean; // the counter switched this tab on
  name: string; // the printer it chose
  st: St;
  pending: number; stuck: number; oldest: number | null; // slips waiting (from the floor plan, or from the host's own reading of the board)
  floor: boolean; // the floor plan is on screen (it brings the board data itself)
  open: boolean; // the printer panel
};

/** One state shared by the host (in the shop layout, on every shop page) and the chip on the floor plan. Outside the booth: the booth has its own layout. */
let state: PrinterState = { on: false, name: "", st: { kind: "off" }, pending: 0, stuck: 0, oldest: null, floor: false, open: false };
const subs = new Set<() => void>();
export const getPrinter = () => state;
export function setPrinter(p: Partial<PrinterState>) {
  const next = { ...state, ...p };
  if ((Object.keys(p) as (keyof PrinterState)[]).every((k) => Object.is(state[k], next[k]))) return;
  state = next;
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const usePrinter = () => useSyncExternalStore(subscribe, getPrinter, getPrinter);
