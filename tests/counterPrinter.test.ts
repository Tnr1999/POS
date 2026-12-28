import { describe, expect, it } from "vitest";
import { BANNER_AFTER_MS, WINDOW_MS, printerState, shouldClaim, shouldPollBoard, shouldResume, showBanner, waiting } from "@/lib/print/shop/counterLogic";

const NOW = Date.parse("2026-12-28T12:00:00Z");
const iso = (agoMs: number) => new Date(NOW - agoMs).toISOString();
const row = (askedAgo: number | null, printedAgo: number | null = null) => ({ session: askedAgo === null ? null : { askedAt: iso(askedAgo), printedAt: printedAgo === null ? null : iso(printedAgo) } });

describe("counter printer: which printer it may use (the booth's must never be taken)", () => {
  const chosen = "JK-5802H", booth = "Booth-58";
  it("resumes on another shop page only when this tab was switched on and the printer connected is the chosen one", () => {
    expect(shouldResume({ flagged: true, connected: true, connectedName: chosen, savedName: chosen })).toBe(true);
    // the bug QA found: the booth connected a printer, the tab was never switched on by the counter
    expect(shouldResume({ flagged: false, connected: true, connectedName: booth, savedName: chosen })).toBe(false);
    expect(shouldResume({ flagged: false, connected: true, connectedName: chosen, savedName: chosen })).toBe(false);
    // switched on earlier, but the connected printer is now another one
    expect(shouldResume({ flagged: true, connected: true, connectedName: booth, savedName: chosen })).toBe(false);
    expect(shouldResume({ flagged: true, connected: false, connectedName: "", savedName: chosen })).toBe(false);
    expect(shouldResume({ flagged: true, connected: true, connectedName: chosen, savedName: "" })).toBe(false);
  });
  it("before each print: off, offline, someone else's printer, or fine", () => {
    expect(printerState({ on: false, connected: true, connectedName: chosen, savedName: chosen })).toBe("off");
    expect(printerState({ on: true, connected: false, connectedName: "", savedName: chosen })).toBe("offline");
    expect(printerState({ on: true, connected: true, connectedName: booth, savedName: chosen })).toBe("other");
    expect(printerState({ on: true, connected: true, connectedName: chosen, savedName: chosen })).toBe("ok");
  });
});

describe("counter printer: slips waiting and when to ask the server", () => {
  it("counts slips inside the 10-minute window and older ones separately; printed ones do not count", () => {
    const w = waiting([row(5_000), row(WINDOW_MS - 1_000), row(WINDOW_MS + 1_000), row(30_000, 10_000), row(30_000, 40_000), row(null)], NOW);
    // the 4th was printed after it was asked (done); the 5th was printed BEFORE it was asked again ("print another"), so it waits
    expect(w).toEqual({ pending: 3, stuck: 1, oldest: NOW - (WINDOW_MS - 1_000) });
    expect(waiting([row(null)], NOW)).toEqual({ pending: 0, stuck: 0, oldest: null });
  });
  it("asks the queue only when the printer is fine, a slip waits and the page is on screen", () => {
    expect(shouldClaim({ state: "ok", pending: 1, visible: true })).toBe(true);
    expect(shouldClaim({ state: "ok", pending: 0, visible: true })).toBe(false); // idle: no request at all
    expect(shouldClaim({ state: "ok", pending: 1, visible: false })).toBe(false);
    for (const state of ["off", "offline", "other"] as const) expect(shouldClaim({ state, pending: 3, visible: true })).toBe(false);
  });
  it("reads the board on other shop pages only while the counter prints or a slip is known to wait (the floor plan brings its own)", () => {
    expect(shouldPollBoard({ floorShown: true, on: true, pending: 2, visible: true })).toBe(false);
    expect(shouldPollBoard({ floorShown: false, on: false, pending: 0, visible: true })).toBe(false);
    expect(shouldPollBoard({ floorShown: false, on: true, pending: 0, visible: true })).toBe(true);
    expect(shouldPollBoard({ floorShown: false, on: false, pending: 1, visible: true })).toBe(true);
    expect(shouldPollBoard({ floorShown: false, on: true, pending: 1, visible: false })).toBe(false);
  });
  it("the strip on other pages: after a slip has waited a while, or when old ones are stuck; never on the floor plan", () => {
    const base = { floorShown: false, pending: 1, stuck: 0, oldest: NOW - BANNER_AFTER_MS - 1, now: NOW };
    expect(showBanner(base)).toBe(true);
    expect(showBanner({ ...base, oldest: NOW - 2_000 })).toBe(false); // a phone that just opened a table
    expect(showBanner({ ...base, pending: 0, oldest: null, stuck: 2 })).toBe(true);
    expect(showBanner({ ...base, pending: 0, oldest: null })).toBe(false);
    expect(showBanner({ ...base, floorShown: true })).toBe(false);
  });
});
