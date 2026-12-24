import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { COMMANDS, ROLES, ROOMS, overwritesFor, salesText, stockText, verifySignature } from "@/lib/discordBot";

const kp = generateKeyPairSync("ed25519");
const pubHex = (kp.publicKey.export({ format: "der", type: "spki" }) as Buffer).subarray(-32).toString("hex");
const sig = (ts: string, body: string) => sign(null, Buffer.from(ts + body), kp.privateKey).toString("hex");

describe("discord signature", () => {
  it("accepts Discord's signature and nothing else", () => {
    const ts = "1700000000", body = '{"type":1}';
    expect(verifySignature(pubHex, sig(ts, body), ts, body)).toBe(true);
    expect(verifySignature(pubHex, sig(ts, body), ts, body + " ")).toBe(false); // body changed
    expect(verifySignature(pubHex, sig(ts, body), "1700000001", body)).toBe(false); // time changed
    expect(verifySignature(pubHex, "00".repeat(64), ts, body)).toBe(false);
    expect(verifySignature("", sig(ts, body), ts, body)).toBe(false); // no key set
    expect(verifySignature(pubHex, "zz", ts, body)).toBe(false);
    expect(verifySignature(pubHex, sig(ts, body), "", body)).toBe(false);
  });
});

describe("rooms and roles", () => {
  const ids = Object.fromEntries(ROLES.map((r, i) => [r, `r${i}`]));
  const seen = (room: string) => overwritesFor(ROOMS.find((r) => r.name === room)!, ids, "G", "BOT");
  it("has the seven rooms and five roles", () => {
    expect(ROOMS.map((r) => r.name)).toEqual(["เตือนด่วน", "สรุปยอด", "ขายบูธ", "ขายร้าน", "สลิป", "kitchen", "bar"]);
    expect(ROLES).toEqual(["เจ้าของ", "ผู้จัดการ", "พนักงานขาย", "ครัว", "บาร์"]);
  });
  it("shuts everyone out and lets in only the proposed roles (owner sees every room)", () => {
    for (const r of ROOMS) expect(seen(r.name)[0]).toEqual({ id: "G", type: 0, allow: "0", deny: "1024" });
    const who = (room: string) => seen(room).filter((o) => o.type === 0 && o.id !== "G").map((o) => o.id).sort();
    expect(who("เตือนด่วน")).toEqual(["r0", "r1"]);
    expect(who("สรุปยอด")).toEqual(["r0"]);
    expect(who("ขายบูธ")).toEqual(["r0", "r1"]);
    expect(who("ขายร้าน")).toEqual(["r0", "r1"]);
    expect(who("สลิป")).toEqual(["r0", "r1", "r2"]);
    expect(who("kitchen")).toEqual(["r0", "r3"]);
    expect(who("bar")).toEqual(["r0", "r4"]);
    for (const r of ROOMS) expect(seen(r.name).at(-1)).toMatchObject({ id: "BOT", type: 1 });
  });
  it("never asks for Administrator", () => {
    for (const r of ROOMS) for (const o of seen(r.name)) expect(Number(o.allow) & (1 << 3)).toBe(0);
  });
  it("two read-only commands", () => {
    expect(COMMANDS.map((c) => c.name)).toEqual(["ยอดวันนี้", "สต็อก"]);
    for (const c of COMMANDS) expect(c.name).toMatch(/^[-_\p{L}\p{N}\p{sc=Thai}]{1,32}$/u);
  });
});

describe("answers", () => {
  const s = (bills: number, total: number, cash: number, pp: number) => ({ bills, total, byMethod: [{ method: "CASH", total: cash }, { method: "PROMPTPAY", total: pp }] });
  it("sales for booth and shop apart", () => {
    expect(salesText("2026-12-24", s(3, 24000, 16000, 8000), s(0, 0, 0, 0))).toBe(
      "ยอดวันนี้ 2026-12-24\n**บูธ** 3 บิล · เงินสด ฿160 · เงินโอน ฿80 · รวม ฿240\n**ร้าน** 0 บิล · เงินสด ฿0 · เงินโอน ฿0 · รวม ฿0");
  });
  it("stock lowest first, marked at the low line, and cut before Discord's limit", () => {
    const t = stockText([{ name: "ช้าง", stock: 0, where: "บูธ" }, { name: "สิงห์", stock: 4, where: null }, { name: "ลีโอ", stock: 30, where: null }], 5);
    expect(t).toContain("🔴 ช้าง (บูธ) เหลือ 0");
    expect(t).toContain("🟠 สิงห์ เหลือ 4");
    expect(t).toContain("▫️ ลีโอ เหลือ 30");
    expect(stockText([], 5)).toBe("ยังไม่มีรายการที่นับสต็อก");
    const many = Array.from({ length: 300 }, (_, i) => ({ name: `เมนู${i}`, stock: i, where: null }));
    const cut = stockText(many, 5);
    expect(cut.length).toBeLessThan(2000);
    expect(cut).toMatch(/…และอีก \d+ รายการ$/);
  });
});
