import { describe, expect, it } from "vitest";
import { clean, closeMessage, paidMessage, payText, sendDiscord, voidMessage } from "@/lib/discord";

const res = (status: number, retry?: number) => ({ status, headers: { get: (n: string) => (n === "retry-after" && retry !== undefined ? String(retry) : null) }, json: async () => ({ retry_after: retry }) });

describe("discord messages", () => {
  it("cash bill", () => {
    expect(paidMessage({ label: "A1009", where: "บูธเบียร์", pays: [{ method: "CASH", amount: 83000 }], total: 83000 })).toBe("บิล A1009 · บูธเบียร์ · เงินสด ฿830");
  });
  it("transfer is plain เงินโอน", () => {
    expect(payText([{ method: "PROMPTPAY", amount: 120000 }])).toBe("เงินโอน ฿1,200");
  });
  it("split shows both amounts, cash first", () => {
    expect(payText([{ method: "PROMPTPAY", amount: 33000 }, { method: "CASH", amount: 50000 }])).toBe("เงินสด ฿500 + เงินโอน ฿330");
  });
  it("offline and discount are said", () => {
    const m = paidMessage({ label: "B7", where: "บูธ", pays: [{ method: "CASH", amount: 9000 }], total: 9000, discount: 1000, offline: true });
    expect(m).toContain("ลด ฿10"); expect(m).toContain("ขายตอนเน็ตหลุด");
  });
  it("void and refund", () => {
    expect(voidMessage({ label: "A5", where: "บูธ", total: 10000, reason: "กดผิด" })).toBe("ยกเลิกบิล A5 · บูธ · ฿100 · เหตุผล: กดผิด");
    expect(voidMessage({ label: "#12", where: "ร้าน โต๊ะ 3", total: 25000, refund: true })).toContain("คืนเงิน #12");
  });
  it("closing summary says over / short / exact", () => {
    const base = { where: "บูธ", day: "2026-12-24", bills: 3, cash: 50000, transfer: 30000, counted: 60000, expected: 60000, diff: 0 };
    expect(closeMessage(base)).toContain("รวม ฿800");
    expect(closeMessage(base)).toContain("ตรง");
    expect(closeMessage({ ...base, counted: 59000, diff: -1000 })).toContain("ขาด ฿10");
    expect(closeMessage({ ...base, counted: 61000, diff: 1000 })).toContain("เกิน ฿10");
  });
  it("user text cannot mention anyone or break lines", () => {
    const c = clean("@everyone\nhello <@123> `x`");
    expect(c).not.toContain("\n");
    expect(c).not.toMatch(/@(?!\u200b)/);
  });
});

describe("sending", () => {
  it("no link set: nothing sent", async () => {
    let called = false;
    expect(await sendDiscord(undefined, "x", null, async () => { called = true; return res(204); })).toBe(false);
    expect(called).toBe(false);
  });
  it("posts content with all mentions turned off", async () => {
    let body = "";
    expect(await sendDiscord("https://example.invalid/hook", "hi", null, async (_u, i) => { body = i.body; return res(204); })).toBe(true);
    expect(JSON.parse(body)).toEqual({ content: "hi", allowed_mentions: { parse: [] } });
  });
  it("a 429 waits retry_after and tries once more", async () => {
    const waits: number[] = []; let n = 0;
    const ok = await sendDiscord("https://example.invalid/hook", "hi", null, async () => (++n === 1 ? res(429, 1.5) : res(204)), async (ms) => { waits.push(ms); });
    expect(ok).toBe(true); expect(n).toBe(2); expect(waits).toEqual([1500]);
  });
  it("gives up after the second 429, and a huge retry_after is capped", async () => {
    const waits: number[] = [];
    expect(await sendDiscord("https://example.invalid/hook", "hi", null, async () => res(429, 999), async (ms) => { waits.push(ms); })).toBe(false);
    expect(waits).toEqual([5000]);
  });
  it("a network error or server error never throws", async () => {
    expect(await sendDiscord("https://example.invalid/hook", "hi", null, async () => { throw new Error("down"); })).toBe(false);
    expect(await sendDiscord("https://example.invalid/hook", "hi", null, async () => res(500))).toBe(false);
  });
  it("long text is cut under Discord's limit", async () => {
    let body = "";
    await sendDiscord("https://example.invalid/hook", "ก".repeat(5000), null, async (_u, i) => { body = i.body; return res(204); });
    expect(JSON.parse(body).content.length).toBe(1900);
  });
});

import { cashOffMessage, crossings, lowStockMessage } from "@/lib/discord";
describe("urgent room", () => {
  it("cancel names who pressed it", () => {
    expect(voidMessage({ label: "A5", where: "บูธ", total: 10000, reason: "กดผิด", by: "สมชาย" })).toBe("ยกเลิกบิล A5 · บูธ · ฿100 · โดย สมชาย · เหตุผล: กดผิด");
  });
  it("cash that does not match says short or over, with both numbers", () => {
    expect(cashOffMessage({ where: "บูธ", day: "2026-12-24", diff: -1000, counted: 59000, expected: 60000 })).toBe("เงินสดไม่ตรง บูธ · 2026-12-24 · ขาด ฿10 (นับได้ ฿590 ควรมี ฿600)");
    expect(cashOffMessage({ where: "ร้าน", day: "d", diff: 500, counted: 1, expected: 1 })).toContain("เกิน ฿5");
  });
  it("low stock warns only at the crossing, not on every bill", () => {
    // low line 5: 7 -> 4 crosses; 4 -> 3 does not; 6 -> 5 crosses (5 is low); 9 -> 8 does not
    expect(crossings([{ name: "ช้าง", qty: 3, after: 4 }], 5)).toEqual([{ name: "ช้าง", left: 4 }]);
    expect(crossings([{ name: "ช้าง", qty: 1, after: 3 }], 5)).toEqual([]);
    expect(crossings([{ name: "ช้าง", qty: 1, after: 5 }], 5)).toEqual([{ name: "ช้าง", left: 5 }]);
    expect(crossings([{ name: "ช้าง", qty: 1, after: 8 }], 5)).toEqual([]);
  });
  it("running out is said when it hits zero from stock, and not again afterwards", () => {
    expect(crossings([{ name: "สิงห์", qty: 2, after: 0 }], 5)).toEqual([{ name: "สิงห์", left: 0 }]);
    expect(crossings([{ name: "สิงห์", qty: 2, after: 0 }], 5)).toHaveLength(1);
    expect(crossings([{ name: "สิงห์", qty: 1, after: -1 }], 5)).toEqual([]); // was already at 0
  });
  it("messages", () => {
    expect(lowStockMessage({ where: "บูธเบียร์", name: "เบียร์ช้าง", left: 4 })).toBe("ใกล้หมด เบียร์ช้าง เหลือ 4 · บูธเบียร์");
    expect(lowStockMessage({ where: "บูธเบียร์", name: "เบียร์ช้าง", left: 0 })).toBe("หมดแล้ว เบียร์ช้าง · บูธเบียร์");
  });
});

import { orderContent, orderEmbed } from "@/lib/discord";
import { kindsFor, SAY_EN } from "@/lib/kitchenSound";
describe("kitchen and bar rooms", () => {
  it("the spoken words lead the message", () => {
    expect(orderContent("KITCHEN", "โต๊ะ 3")).toBe("Kitchen order โต๊ะ 3");
    expect(orderContent("BAR", "โต๊ะ 3")).toBe("Bar order โต๊ะ 3");
  });
  it("lines, notes and mentions in the embed", () => {
    const e = orderEmbed("BAR", [{ name: "ชาเย็น @everyone", qty: 2, note: "หวานน้อย" }, { name: "น้ำ", qty: 1 }], "รีบ\nมาก");
    expect(e.title).toBe("Bar");
    expect(e.description).toContain("2 × ชาเย็น @\u200beveryone (หวานน้อย)");
    expect(e.description).toContain("1 × น้ำ");
    expect(e.description).not.toMatch(/@(?!\u200b)/);
  });
  it("embeds ride along and mentions stay off", async () => {
    let body = "";
    await sendDiscord("https://example.invalid/h", "Kitchen order", { embeds: [{ title: "Kitchen", description: "1 × x" }] }, async (_u, i) => { body = i.body; return res(204); });
    expect(JSON.parse(body)).toEqual({ content: "Kitchen order", embeds: [{ title: "Kitchen", description: "1 × x" }], allowed_mentions: { parse: [] } });
  });
  it("device voice fallback words and kinds per tab", () => {
    expect(SAY_EN).toEqual({ KITCHEN: "Kitchen order", BAR: "Bar order" });
    expect(kindsFor([{ station: "BAR" }, { station: "KITCHEN" }, { station: "KITCHEN" }], "ALL")).toEqual(["KITCHEN", "BAR"]);
    expect(kindsFor([{ station: "BAR" }, { station: "KITCHEN" }], "BAR")).toEqual(["BAR"]);
  });
});
