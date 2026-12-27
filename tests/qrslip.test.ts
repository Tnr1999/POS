import { describe, expect, it } from "vitest";
import { clock, nameSlip, qrCommand, qrMatrix, qrRaster, tableSlip, testSlip, wrapName } from "@/lib/print/shop/qrslip";

const O = { codePage: 30, marksTakeColumn: false, feed: 4, qr: "A" as const };
const URL16 = "https://pos-iota-cyan.vercel.app/t/HWh17kEnd1-bhF7L"; // a real-looking link (51 chars)

const has = (b: Uint8Array, seq: number[]) => { for (let i = 0; i + seq.length <= b.length; i++) if (seq.every((v, k) => b[i + k] === v)) return true; return false; };

describe("table QR slip bytes", () => {
  it("a normal link is a 33-module QR; the picture version is 8 dots a module with a quiet edge, 34 bytes wide", () => {
    expect(qrMatrix(URL16).size).toBe(33);
    const r = qrRaster(URL16);
    expect(r.moduleDots).toBe(8);
    expect(r.width).toBe(33 * 8 + 8);
    const head = r.bytes.slice(0, 8);
    expect(head.slice(0, 4)).toEqual([0x1d, 0x76, 0x30, 0]);
    expect(head[4]).toBe(34); // bytes per row
  });
  it("a longer link (37 modules) still prints 8 dots a module; only when 8 would not fit the paper does it step down", () => {
    const long = "https://example-restaurant-with-a-long-name.example.com/t/HWh17kEnd1-bhF7L?x=1";
    expect(qrMatrix(long).size).toBeGreaterThanOrEqual(37);
    expect(qrRaster(long).moduleDots).toBe(8);
    const huge = "https://example.com/t/" + "a".repeat(200);
    const r = qrRaster(huge);
    expect(qrMatrix(huge).size).toBeGreaterThan(47);
    expect(r.moduleDots).toBeLessThan(8);
    expect(r.width).toBeLessThanOrEqual(384);
  });
  it("the printer's own QR command carries the link, level M, and is refused over 119 bytes", () => {
    const c = qrCommand(URL16);
    expect(c.slice(0, 9)).toEqual([0x1d, 0x28, 0x6b, 4, 0, 0x31, 0x41, 0x32, 0]);
    expect(c).toContain(0x45); // error correction
    expect(String.fromCharCode(...c.slice(c.indexOf(0x50) + 2, c.indexOf(0x50) + 2 + URL16.length))).toBe(URL16);
    expect(() => qrCommand("x".repeat(120))).toThrow();
  });
  it("the name is 2x2 bold and wraps at 16 columns; marks above letters take none", () => {
    expect(wrapName("โต๊ะ 5", 16, false)).toEqual(["โต๊ะ 5"]);
    const long = wrapName("ห้องวีไอพีริมหน้าต่างชั้นสอง ฝั่งสวน", 16, false);
    expect(long.length).toBeGreaterThan(1);
    for (const l of long) expect([...l].filter((c) => !/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(c)).length).toBeLessThanOrEqual(16);
  });
  it("the slip: reset, Thai code page, centred, big bold name, QR, words, feed", () => {
    const b = tableSlip({ tableName: "โต๊ะ 5", url: URL16, openedAt: "2026-12-27T12:42:00Z" }, O);
    expect([...b.slice(0, 2)]).toEqual([0x1b, 0x40]);
    expect(has(b, [0x1b, 0x74, 30])).toBe(true);
    expect(has(b, [0x1b, 0x61, 1])).toBe(true);
    expect(has(b, [0x1d, 0x21, 0x11])).toBe(true); // 2x2
    expect(has(b, [0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30])).toBe(true); // print the QR
    expect(has(b, [0x1b, 0x64, 4])).toBe(true);
    expect(clock("2026-12-27T12:42:00Z")).toBe("19:42"); // Thai time
    const B = tableSlip({ tableName: "โต๊ะ 5", url: URL16, openedAt: "2026-12-27T12:42:00Z" }, { ...O, qr: "B" });
    expect(has(B, [0x1d, 0x76, 0x30, 0])).toBe(true);
    expect(has(B, [0x1d, 0x28, 0x6b])).toBe(false);
  });
  it("the test slip holds both ways on one short slip; the name slip is one line", () => {
    const t = testSlip(URL16, O);
    expect(has(t, [0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30])).toBe(true);
    expect(has(t, [0x1d, 0x76, 0x30, 0])).toBe(true);
    expect(has(t, [0x1b, 0x64, 3])).toBe(true); // short feed: saves paper
    expect(nameSlip("เคาน์เตอร์", O).length).toBeLessThan(60);
  });
});
