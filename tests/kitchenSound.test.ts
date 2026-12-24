import { describe, expect, it } from "vitest";
import { phrasesFor, readSound, SAY } from "@/lib/kitchenSound";

const K = { station: "KITCHEN" as const }, B = { station: "BAR" as const };
describe("kitchen voice", () => {
  it("says one phrase per kind, kitchen first, even for many dishes", () => {
    expect(phrasesFor([B, K, K, B, K], "ALL")).toEqual([SAY.KITCHEN, SAY.BAR]);
  });
  it("a station tab only says its own kind", () => {
    expect(phrasesFor([K, B], "KITCHEN")).toEqual(["ครัวเข้าแล้ว"]);
    expect(phrasesFor([K, B], "BAR")).toEqual(["เครื่องดื่มเข้าแล้ว"]);
    expect(phrasesFor([K], "BAR")).toEqual([]);
  });
  it("nothing new, nothing said", () => { expect(phrasesFor([], "ALL")).toEqual([]); });
  it("saved choice: only '1' means on", () => {
    expect(readSound("1")).toBe(true);
    expect(readSound("0")).toBe(false);
    expect(readSound(null)).toBe(false);
  });
});

import { readStation } from "@/lib/kitchenSound";
describe("remembered tab", () => {
  it("only a real tab is restored, anything else is ALL", () => {
    expect(readStation("BAR")).toBe("BAR");
    expect(readStation("KITCHEN")).toBe("KITCHEN");
    expect(readStation("ALL")).toBe("ALL");
    expect(readStation(null)).toBe("ALL");
    expect(readStation("x")).toBe("ALL");
  });
});
