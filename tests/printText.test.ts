import { describe, expect, it } from "vitest";
import { cp874, plain } from "@/lib/print/booth/text";

describe("text for the thermal printer", () => {
  it("turns characters the Thai code page lacks into plain ones", () => {
    expect(plain("ชาเย็น · L")).toBe("ชาเย็น - L");
    expect(plain("“ลาเต้” – ร้อน…")).toBe('"ลาเต้" - ร้อน...');
    expect(plain("café 🍺 ice")).toBe("cafe  ice");
  });
  it("never leaves a question mark for a menu option separator", () => {
    expect(cp874("ชาเย็น · L")).not.toContain(0x3f);
  });
  it("keeps Thai letters and tone marks as the single-byte codes", () => {
    expect(cp874("ก็")).toEqual([0xa1, 0xe7]);
  });
});
