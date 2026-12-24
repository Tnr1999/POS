import { describe, expect, it } from "vitest";
import { parseSubscription, pushPayload, pushSupport, servedPayload, urlBase64ToBytes } from "@/lib/push";

describe("kitchen notifications", () => {
  it("says what the station expects, with the table and dishes", () => {
    const p = pushPayload("KITCHEN", "โต๊ะ 3", [{ name: "ผัดกะเพรา", qty: 2, note: "ไม่เผ็ด" }, { name: "ข้าวไข่ดาว", qty: 1 }]);
    expect(p.title).toBe("ครัวเข้าแล้ว · โต๊ะ 3");
    expect(p.body).toBe("2 × ผัดกะเพรา (ไม่เผ็ด)\n1 × ข้าวไข่ดาว");
    expect(pushPayload("BAR", "โต๊ะ 3", [{ name: "ชาเขียว", qty: 1 }]).title).toBe("เครื่องดื่มเข้าแล้ว · โต๊ะ 3");
    expect(p.url).toBe("/shop/kitchen");
  });
  it("keeps a long order short and strips mentions", () => {
    const lines = Array.from({ length: 9 }, (_, i) => ({ name: `เมนู${i}`, qty: 1 }));
    expect(pushPayload("KITCHEN", "x", lines).body).toContain("+3 รายการ");
    expect(pushPayload("KITCHEN", "@everyone", [{ name: "a", qty: 1 }]).title).not.toContain("@everyone");
  });
  it("accepts only a well-formed https subscription", () => {
    const ok = { endpoint: "https://push.example/abc", keys: { p256dh: "k", auth: "a" } };
    expect(parseSubscription(ok)).toEqual({ endpoint: "https://push.example/abc", p256dh: "k", auth: "a" });
    expect(parseSubscription({ ...ok, endpoint: "http://x" })).toBeNull();
    expect(parseSubscription({ endpoint: "https://x" })).toBeNull();
    expect(parseSubscription(null)).toBeNull();
  });
  it("iPhone needs the Home Screen app", () => {
    const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)";
    expect(pushSupport({ ua: iphone, standalone: false, hasPush: false })).toBe("need-home-screen");
    expect(pushSupport({ ua: iphone, standalone: true, hasPush: true })).toBe("ok");
    expect(pushSupport({ ua: "Android Chrome", standalone: false, hasPush: true })).toBe("ok");
    expect(pushSupport({ ua: "Desktop", standalone: false, hasPush: false })).toBe("unsupported");
  });
  it("decodes the public key", () => { expect(Array.from(urlBase64ToBytes("AQID"))).toEqual([1, 2, 3]); });
});

import { beforeEach, vi } from "vitest";
import { db, reset } from "./helpers";

const sent: { endpoint: string; payload: string }[] = [];
vi.mock("web-push", () => ({
  sendNotification: async (s: { endpoint: string }, payload: string) => { sent.push({ endpoint: s.endpoint, payload }); if (s.endpoint.includes("gone")) throw Object.assign(new Error("gone"), { statusCode: 410 }); },
}));

describe("sending to the stations' phones", () => {
  beforeEach(async () => { await reset(); sent.length = 0; });
  const sub = (endpoint: string, station: string) => ({ endpoint, p256dh: "k", auth: "a", station });
  it("goes only to that station, drops dead phones", async () => {
    const prisma = await db();
    await prisma.pushSubscription.createMany({ data: [sub("https://p/kitchen1", "KITCHEN"), sub("https://p/gone-kitchen", "KITCHEN"), sub("https://p/bar1", "BAR")] });
    const { sendStationPush } = await import("@/server/push");
    await sendStationPush("KITCHEN", "โต๊ะ 1", [{ name: "ผัดกะเพรา", qty: 1 }]);
    expect(sent.map((s) => s.endpoint).sort()).toEqual(["https://p/gone-kitchen", "https://p/kitchen1"]);
    expect(JSON.parse(sent[0].payload).title).toBe("ครัวเข้าแล้ว · โต๊ะ 1");
    expect((await prisma.pushSubscription.findMany()).map((s) => s.endpoint).sort()).toEqual(["https://p/bar1", "https://p/kitchen1"]);
    vi.unstubAllEnvs();
  });
});

describe("telling the floor staff a dish is ready", () => {
  beforeEach(async () => { await reset(); sent.length = 0;  });
  const setup = async () => {
    const prisma = await db();
    await prisma.pushSubscription.createMany({ data: [{ endpoint: "https://p/waiter", p256dh: "k", auth: "a", station: "SERVE" }, { endpoint: "https://p/kitchen", p256dh: "k", auth: "a", station: "KITCHEN" }] });
    const table = await prisma.table.create({ data: { name: "โต๊ะ 5", token: "tok-t5" } });
    const order = await prisma.order.create({ data: { type: "DINE_IN", tableId: table.id } });
    const mk = (name: string) => prisma.orderItem.create({ data: { orderId: order.id, name, price: 5000, qty: 1, status: "READY" } });
    return { prisma, order, a: await mk("ข้าวผัด"), b: await mk("ต้มยำ") };
  };
  it("says only 'อาหารเสร็จแล้ว', table underneath, tap opens that bill", () => {
    const p = servedPayload("โต๊ะ 5", "o1");
    expect(p.title).toBe("อาหารเสร็จแล้ว"); expect(p.body).toBe("โต๊ะ 5"); expect(p.url).toBe("/shop?order=o1");
  });
  it("two dishes of one table pressed close together give one alert, to the floor staff only", async () => {
    const { a, b, prisma } = await setup();
    await prisma.orderItem.update({ where: { id: b.id }, data: { updatedAt: new Date(Date.now() + 1000) } });
    const { announceReady } = await import("@/server/notify");
    await announceReady(a.id, 0); await announceReady(b.id, 0);
    expect(sent.map((s) => s.endpoint)).toEqual(["https://p/waiter"]);
    expect(JSON.parse(sent[0].payload).body).toBe("โต๊ะ 5");
  });
  it("no alert if the kitchen took it back before it was sent; the earlier dish still speaks", async () => {
    const { a, b, prisma } = await setup();
    await prisma.orderItem.update({ where: { id: b.id }, data: { status: "PREPARING" } });
    const { announceReady } = await import("@/server/notify");
    await announceReady(b.id, 0);
    expect(sent).toHaveLength(0);
    await announceReady(a.id, 0);
    expect(sent).toHaveLength(1);
  });
});

describe("VAPID keys", () => {
  it("come from AUTH_SECRET: same secret, same keys; another secret, other keys; valid P-256", async () => {
    const { vapidFor } = await import("@/server/push");
    const a = vapidFor("a-long-enough-secret-1234", {}), b = vapidFor("a-long-enough-secret-1234", {}), c = vapidFor("another-secret-value-5678", {});
    expect(a).toEqual(b); expect(a.publicKey).not.toBe(c.publicKey); expect(a.privateKey).not.toBe(a.publicKey);
    expect(Buffer.from(a.publicKey, "base64url")).toHaveLength(65); expect(Buffer.from(a.privateKey, "base64url")).toHaveLength(32);
    expect(a.subject).toMatch(/^(mailto:|https:)/);
  });
  it("explicit environment keys win", async () => {
    const { vapidFor } = await import("@/server/push");
    expect(vapidFor("a-long-enough-secret-1234", { VAPID_PUBLIC_KEY: "P", VAPID_PRIVATE_KEY: "S", VAPID_SUBJECT: "mailto:x@y.z" })).toEqual({ publicKey: "P", privateKey: "S", subject: "mailto:x@y.z" });
  });
});
