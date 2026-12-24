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

import { decodeStatus } from "@/lib/print/bluetooth";
describe("printer status bytes (DLE EOT)", () => {
  it("paper sensor: normal, near end, out", () => {
    expect(decodeStatus(4, 0x12)).toMatchObject({ ok: true, problem: null, lines: ["มีกระดาษ"] });
    expect(decodeStatus(4, 0x1e).problem).toBe("nearend");
    expect(decodeStatus(4, 0x72).problem).toBe("paper");
  });
  it("offline status: cover open, paper end stop", () => {
    expect(decodeStatus(2, 0x12).ok).toBe(true);
    expect(decodeStatus(2, 0x16).problem).toBe("cover");
    expect(decodeStatus(2, 0x32).problem).toBe("paper");
  });
  it("error status and online flag", () => {
    expect(decodeStatus(3, 0x12).ok).toBe(true);
    expect(decodeStatus(3, 0x72).problem).toBe("error");
    expect(decodeStatus(1, 0x1a).problem).toBe("error");
    expect(decodeStatus(1, 0x12).ok).toBe(true);
  });
});
