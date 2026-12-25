import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, reset, seedBooths } from "./helpers";
import { imageKind, sendDiscordFile, slipCaption } from "@/lib/discord";
import { fitSize } from "@/lib/slipImage";
import { classify } from "@/lib/slipOutbox";

vi.mock("server-only", () => ({}));
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5]);

describe("slip photo helpers", () => {
  it("shrinks to 1600 px on the long side and never enlarges", () => {
    expect(fitSize(4000, 3000)).toEqual({ w: 1600, h: 1200 });
    expect(fitSize(3000, 4000)).toEqual({ w: 1200, h: 1600 });
    expect(fitSize(800, 600)).toEqual({ w: 800, h: 600 });
  });
  it("accepts only real photos by their first bytes", () => {
    expect(imageKind(JPEG)?.mime).toBe("image/jpeg");
    expect(imageKind(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5, 6]))?.mime).toBe("image/png");
    expect(imageKind(new TextEncoder().encode("<html>not a photo</html>"))).toBeNull();
    expect(imageKind(new Uint8Array())).toBeNull();
  });
  it("caption: bill, where, transfer amount, seller; no mentions", () => {
    expect(slipCaption({ label: "B7", where: "บูธเบียร์", transfer: 48000, by: "สมชาย", device: 2 })).toBe("**บูธเบียร์ · บิล B7 · ฿480**\nพร้อมเพย์ · สมชาย · เครื่อง 2");
    expect(slipCaption({ label: "#3", where: "ร้าน โต๊ะ 2", transfer: 100, by: "@everyone" })).not.toContain("@everyone");
  });
  it("retries by itself when offline or the bill is not in yet; a missing room needs a person", () => {
    expect(classify(0).status).toBe("waiting"); expect(classify(404)).toEqual({ status: "waiting", reason: "bill_not_synced" });
    expect(classify(502).status).toBe("waiting"); expect(classify(503)).toEqual({ status: "failed", reason: "not_set" });
    expect(classify(422).status).toBe("failed");
  });
});

describe("sending a photo to a webhook", () => {
  const file = { bytes: JPEG, name: "slip.jpg", mime: "image/jpeg" };
  it("posts multipart with mentions switched off", async () => {
    let got: FormData | null = null;
    const f = (async (_u: string, init: { body: FormData }) => { got = init.body; return new Response("{}", { status: 200 }); }) as unknown as typeof fetch;
    expect(await sendDiscordFile("https://hook.test/x", "hello @everyone", file, f)).toBe(true);
    expect(JSON.parse(String(got!.get("payload_json")))).toMatchObject({ content: "hello @everyone", allowed_mentions: { parse: [] } });
    expect((got!.get("files[0]") as File).name).toBe("slip.jpg");
  });
  it("no link: false; 429 once then ok; timeout is not retried", async () => {
    expect(await sendDiscordFile(undefined, "x", file)).toBe(false);
    let n = 0;
    const limited = (async () => (++n === 1 ? new Response("{}", { status: 429, headers: { "retry-after": "0" } }) : new Response("{}", { status: 200 }))) as unknown as typeof fetch;
    expect(await sendDiscordFile("https://hook.test/x", "x", file, limited)).toBe(true); expect(n).toBe(2);
    let m = 0;
    const slow = (async () => { m++; throw new Error("timeout"); }) as unknown as typeof fetch;
    expect(await sendDiscordFile("https://hook.test/x", "x", file, slow)).toBe(false); expect(m).toBe(1);
  });
});

describe("server: a slip for one bill", () => {
  const posts: { content: string; name: string }[] = [];
  beforeEach(async () => {
    await reset(); posts.length = 0;
    vi.stubEnv("DISCORD_WEBHOOK_SLIP", "https://hook.test/slip");
    vi.stubGlobal("fetch", async (_u: string, init: { body: FormData }) => { posts.push({ content: JSON.parse(String(init.body.get("payload_json"))).content, name: (init.body.get("files[0]") as File).name }); return new Response("{}", { status: 200 }); });
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  const boothBill = async (method: "CASH" | "PROMPTPAY") => {
    const { boothSale } = await import("@/server/orders");
    const { beerBooth, beer } = await seedBooths();
    const r = await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method, submissionId: `s-${Math.random()}`, ...(method === "CASH" ? { received: 8000 } : {}) });
    return { r, beerBooth };
  };
  const shopBill = async (method: "CASH" | "PROMPTPAY") => {
    const prisma = await db();
    const o = await prisma.order.create({ data: { type: "TAKEAWAY", status: "PAID", paidAt: new Date(), total: 5000, soldByName: "น้องฟ้า", payments: { create: { method, amount: 5000, received: 5000 } } } });
    return o;
  };

  it("booth transfer bill: photo goes to the slip room with bill number, amount and seller from the database", async () => {
    const { sendSlip } = await import("@/server/slip");
    const { r } = await boothBill("PROMPTPAY");
    expect(await sendSlip("EVENT", { orderId: r.orderId }, JPEG)).toEqual({ ok: true });
    expect(posts).toHaveLength(1);
    expect(posts[0].content).toContain(`บิล ${r.queueLabel}`); expect(posts[0].content).toContain("฿80"); expect(posts[0].content).toContain("บูธเบียร์");
    expect(posts[0].name).toMatch(/^slip-.*\.jpg$/);
  });
  it("the same photo for the same bill again is not posted twice; a new photo is", async () => {
    const { sendSlip } = await import("@/server/slip");
    const { r } = await boothBill("PROMPTPAY");
    await sendSlip("EVENT", { orderId: r.orderId }, JPEG);
    expect(await sendSlip("EVENT", { orderId: r.orderId }, JPEG)).toEqual({ ok: true, duplicate: true });
    expect(posts).toHaveLength(1);
    await sendSlip("EVENT", { orderId: r.orderId }, new Uint8Array([0xff, 0xd8, 0xff, 9, 9, 9, 9, 9]));
    expect(posts).toHaveLength(2);
  });
  it("finds a booth bill by its queue number (offline sales that synced later)", async () => {
    const { sendSlip } = await import("@/server/slip");
    const { r, beerBooth } = await boothBill("PROMPTPAY");
    expect((await sendSlip("EVENT", { boothId: beerBooth.id, label: r.queueLabel }, JPEG)).ok).toBe(true);
    expect(await sendSlip("EVENT", { boothId: beerBooth.id, label: "B999" }, JPEG)).toMatchObject({ ok: false, status: 404 });
  });
  it("cash bills, the other side's bills, other files and big files are refused", async () => {
    const { sendSlip } = await import("@/server/slip");
    const cash = await boothBill("CASH");
    expect(await sendSlip("EVENT", { orderId: cash.r.orderId }, JPEG)).toMatchObject({ ok: false, status: 422, error: "not_transfer" });
    const shop = await shopBill("PROMPTPAY");
    expect(await sendSlip("EVENT", { orderId: shop.id }, JPEG)).toMatchObject({ ok: false, status: 404 }); // booth side cannot send a restaurant bill
    const { r } = await boothBill("PROMPTPAY").catch(() => ({ r: null }));
    void r;
    expect(await sendSlip("SHOP", { orderId: cash.r.orderId }, JPEG)).toMatchObject({ ok: false, status: 404 }); // restaurant side cannot send a booth bill
    expect(await sendSlip("SHOP", { orderId: shop.id }, new TextEncoder().encode("<script>"))).toMatchObject({ ok: false, status: 415 });
    expect(await sendSlip("SHOP", { orderId: shop.id }, new Uint8Array(4_000_001).fill(1))).toMatchObject({ ok: false, status: 413 });
    expect(await sendSlip("SHOP", { orderId: "nope" }, JPEG)).toMatchObject({ ok: false, status: 404 });
    expect(posts).toHaveLength(0);
  });
  it("restaurant transfer bill works; cash does not; no room set up means not_set (and the buttons hide)", async () => {
    const { sendSlip, slipReady } = await import("@/server/slip");
    const t = await shopBill("PROMPTPAY"); const c = await shopBill("CASH");
    expect((await sendSlip("SHOP", { orderId: t.id }, JPEG)).ok).toBe(true);
    expect(posts[0].content).toContain("น้องฟ้า"); expect(posts[0].content).toContain(`#${t.no}`);
    expect(await sendSlip("SHOP", { orderId: c.id }, JPEG)).toMatchObject({ ok: false, error: "not_transfer" });
    expect(await slipReady()).toBe(true);
    vi.unstubAllEnvs();
    expect(await slipReady()).toBe(false);
    expect(await sendSlip("SHOP", { orderId: t.id }, new Uint8Array([0xff, 0xd8, 0xff, 7, 7, 7, 7, 7]))).toMatchObject({ ok: false, status: 503, error: "not_set" });
  });
});
