import { describe, expect, it } from "vitest";
import { clean, closeMessage, paidMessage, payText, sendDiscord, voidMessage } from "@/lib/discord";

const res = (status: number, retry?: number) => ({ status, headers: { get: (n: string) => (n === "retry-after" && retry !== undefined ? String(retry) : null) }, json: async () => ({ retry_after: retry }) });

describe("discord messages", () => {
  it("cash bill", () => {
    expect(paidMessage({ label: "A1009", where: "บูธเบียร์", pays: [{ method: "CASH", amount: 83000 }], total: 83000 })).toBe("บิล A1009 · บูธเบียร์ · เงินสด ฿830");
  });
  it("transfer is marked unconfirmed", () => {
    expect(payText([{ method: "PROMPTPAY", amount: 120000 }])).toBe("โอน ฿1,200 (ยังไม่ยืนยัน)");
  });
  it("split shows both amounts, cash first, and the unconfirmed mark", () => {
    expect(payText([{ method: "PROMPTPAY", amount: 33000 }, { method: "CASH", amount: 50000 }])).toBe("เงินสด ฿500 + โอน ฿330 (ยังไม่ยืนยัน)");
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
    expect(await sendDiscord(undefined, "x", async () => { called = true; return res(204); })).toBe(false);
    expect(called).toBe(false);
  });
  it("posts content with all mentions turned off", async () => {
    let body = "";
    expect(await sendDiscord("https://example.invalid/hook", "hi", async (_u, i) => { body = i.body; return res(204); })).toBe(true);
    expect(JSON.parse(body)).toEqual({ content: "hi", allowed_mentions: { parse: [] } });
  });
  it("a 429 waits retry_after and tries once more", async () => {
    const waits: number[] = []; let n = 0;
    const ok = await sendDiscord("https://example.invalid/hook", "hi", async () => (++n === 1 ? res(429, 1.5) : res(204)), async (ms) => { waits.push(ms); });
    expect(ok).toBe(true); expect(n).toBe(2); expect(waits).toEqual([1500]);
  });
  it("gives up after the second 429, and a huge retry_after is capped", async () => {
    const waits: number[] = [];
    expect(await sendDiscord("https://example.invalid/hook", "hi", async () => res(429, 999), async (ms) => { waits.push(ms); })).toBe(false);
    expect(waits).toEqual([5000]);
  });
  it("a network error or server error never throws", async () => {
    expect(await sendDiscord("https://example.invalid/hook", "hi", async () => { throw new Error("down"); })).toBe(false);
    expect(await sendDiscord("https://example.invalid/hook", "hi", async () => res(500))).toBe(false);
  });
  it("long text is cut under Discord's limit", async () => {
    let body = "";
    await sendDiscord("https://example.invalid/hook", "ก".repeat(5000), async (_u, i) => { body = i.body; return res(204); });
    expect(JSON.parse(body).content.length).toBe(1900);
  });
});
