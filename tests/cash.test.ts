import { describe, expect, it } from "vitest";
import { changeBreakdown } from "@/lib/cash";

describe("changeBreakdown", () => {
  it("splits into largest notes first", () => {
    expect(changeBreakdown(87000).parts).toEqual([{ value: 500, count: 1 }, { value: 100, count: 3 }, { value: 50, count: 1 }, { value: 20, count: 1 }]);
  });
  it("zero and negative give nothing", () => {
    expect(changeBreakdown(0)).toEqual({ parts: [], rest: 0 });
    expect(changeBreakdown(-500).parts).toEqual([]);
  });
  it("keeps satang remainder", () => {
    expect(changeBreakdown(1250)).toEqual({ parts: [{ value: 10, count: 1 }, { value: 2, count: 1 }], rest: 50 });
  });
});
