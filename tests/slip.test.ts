import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, reset, seedBooths } from "./helpers";
import { imageKind, sendDiscordFile, slipCaption } from "@/lib/discord";
import { fitSize } from "@/lib/slipImage";
import { classify, dismissSlip, pendingSlips, retrySlip, slipNames, slipStatus, submitSlip } from "@/lib/slipOutbox";
import { slipText } from "@/lib/useSlip";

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
    expect(slipCaption({ label: "A12", where: "บูธข้าว", transfer: 1000, total: 11000 }).split("\n")[0]).toBe("**บูธข้าว · บิล A12 · โอน ฿10 จากบิล ฿110**"); // split bill
  });
  it("retries by itself only when offline or the bill is not in yet; everything else waits for a person, with its own reason", () => {
    expect(classify(0, false)).toEqual({ status: "waiting", reason: "network" });
    expect(classify(404, true)).toEqual({ status: "waiting", reason: "bill_not_synced" });
    expect(classify(404, false)).toEqual({ status: "failed", reason: "not_transfer" });
    expect(classify(401, true)).toEqual({ status: "failed", reason: "login" });
    expect(classify(502, true)).toEqual({ status: "failed", reason: "discord" }); // Discord down is not "no internet"
    expect(classify(504, true)).toEqual({ status: "failed", reason: "unsure" }); // it may have arrived: never resend by itself
    expect(classify(503, true)).toEqual({ status: "failed", reason: "not_set" });
    expect(classify(422, true).status).toBe("failed");
  });
  it("what the cashier reads: no red box for a bill still syncing; Discord slow and login each say their own thing", () => {
    expect(slipText("waiting", "bill_not_synced").tone).toBe("plain");
    expect(slipText("waiting", "network")).toMatchObject({ tone: "bad", head: "ยังส่งไม่ได้", again: true });
    expect(slipText("failed", "unsure").head).toBe("Discord ตอบช้า");
    expect(slipText("failed", "login").head).toBe("ล็อกอินหมดอายุ");
    expect(slipText("failed", "gave_up").again).toBe(true);
    expect(slipText("sent").tone).toBe("ok");
  });
});

describe("sending a photo to a webhook", () => {
  const file = { bytes: JPEG, name: "slip.jpg", mime: "image/jpeg" };
  it("posts multipart with mentions switched off", async () => {
    let got: FormData | null = null;
    const f = (async (_u: string, init: { body: FormData }) => { got = init.body; return new Response("{}", { status: 200 }); }) as unknown as typeof fetch;
    expect(await sendDiscordFile("https://hook.test/x", "hello @everyone", file, f)).toBe("ok");
    expect(JSON.parse(String(got!.get("payload_json")))).toMatchObject({ content: "hello @everyone", allowed_mentions: { parse: [] } });
    expect((got!.get("files[0]") as File).name).toBe("slip.jpg");
  });
  it("no link: false; 429 once then ok; timeout is not retried", async () => {
    expect(await sendDiscordFile(undefined, "x", file)).toBe("failed");
    let n = 0;
    const limited = (async () => (++n === 1 ? new Response("{}", { status: 429, headers: { "retry-after": "0" } }) : new Response("{}", { status: 200 }))) as unknown as typeof fetch;
    expect(await sendDiscordFile("https://hook.test/x", "x", file, limited)).toBe("ok"); expect(n).toBe(2);
    let m = 0;
    const slow = (async () => { m++; throw new DOMException("timed out", "TimeoutError"); }) as unknown as typeof fetch;
    expect(await sendDiscordFile("https://hook.test/x", "x", file, slow)).toBe("timeout"); expect(m).toBe(1);
    const down = (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch;
    expect(await sendDiscordFile("https://hook.test/x", "x", file, down)).toBe("failed");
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
  it("finds a booth bill by the submission id of an offline sale (never by queue number, which repeats)", async () => {
    const { sendSlip } = await import("@/server/slip");
    const { boothSale } = await import("@/server/orders");
    const { beerBooth, beer } = await seedBooths();
    const r = await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "PROMPTPAY", submissionId: "sub-offline-1" });
    expect((await sendSlip("EVENT", { boothId: beerBooth.id, submissionId: "sub-offline-1" }, JPEG)).ok).toBe(true);
    expect(posts[0].content).toContain(`บิล ${r.queueLabel}`);
    expect(await sendSlip("EVENT", { boothId: beerBooth.id, submissionId: "not-synced-yet" }, JPEG)).toMatchObject({ ok: false, status: 404 }); // the phone waits and asks again
    expect(await sendSlip("EVENT", { boothId: "other-booth", submissionId: "sub-offline-1" }, JPEG)).toMatchObject({ ok: false, status: 404 });
  });
  it("12 offline bills: the first slip still finds its own bill (the phone's list of synced tickets holds only 10)", async () => {
    const { sendSlip } = await import("@/server/slip");
    const { boothSale } = await import("@/server/orders");
    const { riceBooth, rice } = await seedBooths();
    for (let i = 1; i <= 12; i++) await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 1 }], method: "PROMPTPAY", submissionId: `sub-${i}` });
    for (const i of [1, 2, 12]) expect((await sendSlip("EVENT", { boothId: riceBooth.id, submissionId: `sub-${i}` }, new Uint8Array([0xff, 0xd8, 0xff, i, i, i, i, i]))).ok).toBe(true);
    expect(posts).toHaveLength(3);
    expect(posts[0].content).toContain("บิล A1"); expect(posts[1].content).toContain("บิล A2"); expect(posts[2].content).toContain("บิล A12");
  });
  it("a split bill says how much was transferred out of the bill; Discord slow = unsure, Discord down = discord", async () => {
    const { sendSlip } = await import("@/server/slip");
    const prisma = await db();
    const o = await prisma.order.create({ data: { type: "TAKEAWAY", status: "PAID", paidAt: new Date(), total: 11000, payments: { create: [{ method: "PROMPTPAY", amount: 1000, received: 1000 }, { method: "CASH", amount: 10000, received: 10000 }] } } });
    expect((await sendSlip("SHOP", { orderId: o.id }, JPEG)).ok).toBe(true);
    expect(posts[0].content).toContain("โอน ฿10 จากบิล ฿110"); expect(posts[0].content).toContain("พร้อมเพย์ + เงินสด");
    vi.stubGlobal("fetch", async () => { throw new DOMException("t", "TimeoutError"); });
    expect(await sendSlip("SHOP", { orderId: o.id }, new Uint8Array([0xff, 0xd8, 0xff, 5, 5, 5, 5, 5]))).toMatchObject({ ok: false, status: 504, error: "unsure" });
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 500 }));
    expect(await sendSlip("SHOP", { orderId: o.id }, new Uint8Array([0xff, 0xd8, 0xff, 6, 6, 6, 6, 6]))).toMatchObject({ ok: false, status: 502, error: "discord" });
  });
  it("sender deleted in Discord (404): room_gone, status 410", async () => {
    const { sendSlip } = await import("@/server/slip");
    const prisma = await db();
    const shop = await prisma.order.create({ data: { type: "TAKEAWAY", status: "PAID", paidAt: new Date(), total: 5000, payments: { create: { method: "PROMPTPAY", amount: 5000, received: 5000 } } } });
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 404 }));
    expect(await sendSlip("SHOP", { orderId: shop.id }, new Uint8Array([0xff, 0xd8, 0xff, 7, 7, 7, 7, 7]))).toMatchObject({ ok: false, status: 410, error: "room_gone" });
  });
  it("the booth is named with the word booth; a restaurant bill without a seller names who sent the slip; Discord says wait = busy", async () => {
    const { sendSlip, slipBillKnown } = await import("@/server/slip");
    const prisma = await db();
    const bo = await prisma.booth.create({ data: { name: "เครื่องดื่ม", prefix: "A", sort: 9 } });
    const order = await prisma.order.create({ data: { type: "TAKEAWAY", status: "PAID", paidAt: new Date(), total: 27000, boothId: bo.id, queueNo: 619, queueDay: "2026-12-25", payments: { create: { method: "PROMPTPAY", amount: 27000, received: 27000 } }, items: { create: { name: "x", price: 27000, qty: 1, submissionKey: "sub-q:0" } } } });
    expect(await slipBillKnown(bo.id, "sub-q")).toBe(true); expect(await slipBillKnown(bo.id, "nope")).toBe(false); expect(await slipBillKnown("other", "sub-q")).toBe(false);
    expect((await sendSlip("EVENT", { orderId: order.id }, JPEG)).ok).toBe(true);
    expect(posts[0].content.split("\n")[0]).toBe("**บูธ เครื่องดื่ม · บิล A619 · ฿270**");
    const shop = await prisma.order.create({ data: { type: "TAKEAWAY", status: "PAID", paidAt: new Date(), total: 5000, payments: { create: { method: "PROMPTPAY", amount: 5000, received: 5000 } } } });
    expect((await sendSlip("SHOP", { orderId: shop.id }, JPEG, { id: "nobody", name: "น้องมด" })).ok).toBe(true);
    expect(posts[1].content).toContain("น้องมด");
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 429, headers: { "retry-after": "0" } }));
    expect(await sendSlip("SHOP", { orderId: shop.id }, new Uint8Array([0xff, 0xd8, 0xff, 8, 8, 8, 8, 8]))).toMatchObject({ ok: false, status: 429, error: "busy" });
  });
  it("cash bills, the other side's bills, other files and big files are refused", async () => {
    const { sendSlip } = await import("@/server/slip");
    const cash = await boothBill("CASH");
    expect(await sendSlip("EVENT", { orderId: cash.r.orderId }, JPEG)).toMatchObject({ ok: false, status: 422, error: "not_transfer" });
    const shop = await shopBill("PROMPTPAY");
    expect(await sendSlip("EVENT", { orderId: shop.id }, JPEG)).toMatchObject({ ok: false, status: 404 }); // booth side cannot send a restaurant bill
    expect(await sendSlip("SHOP", { orderId: cash.r.orderId }, JPEG)).toMatchObject({ ok: false, status: 404 }); // restaurant side cannot send a booth bill
    expect(await sendSlip("SHOP", { orderId: shop.id }, new TextEncoder().encode("<script>"))).toMatchObject({ ok: false, status: 415 });
    expect(await sendSlip("SHOP", { orderId: shop.id }, new Uint8Array(4_000_001).fill(1))).toMatchObject({ ok: false, status: 413 });
    expect(await sendSlip("SHOP", { orderId: "nope" }, JPEG)).toMatchObject({ ok: false, status: 404 });
    expect(posts).toHaveLength(0);
  });
  it("restaurant transfer bill works; cash does not; no room set up means not_set (and the buttons hide)", async () => {
    const { sendSlip, slipReady, forgetSlipReady } = await import("@/server/slip");
    const t = await shopBill("PROMPTPAY"); const c = await shopBill("CASH");
    expect((await sendSlip("SHOP", { orderId: t.id }, JPEG)).ok).toBe(true);
    expect(posts[0].content).toContain("น้องฟ้า"); expect(posts[0].content).toContain(`#${t.no}`);
    expect(await sendSlip("SHOP", { orderId: c.id }, JPEG)).toMatchObject({ ok: false, error: "not_transfer" });
    expect(await slipReady()).toBe(true);
    vi.unstubAllEnvs(); forgetSlipReady();
    expect(await slipReady()).toBe(false);
    expect(await sendSlip("SHOP", { orderId: t.id }, new Uint8Array([0xff, 0xd8, 0xff, 7, 7, 7, 7, 7]))).toMatchObject({ ok: false, status: 503, error: "not_set" });
  });
});

describe("slip outbox on the phone", () => {
  const settle = () => new Promise((r) => setTimeout(r, 30));
  afterEach(() => { vi.unstubAllGlobals(); });
  it("names: first two, then 'and N more'", () => {
    expect(slipNames(["2-01", "2-02"])).toBe("2-01, 2-02");
    expect(slipNames(Array.from({ length: 12 }, (_, i) => `2-${String(i + 1).padStart(2, "0")}`))).toBe("2-01, 2-02 และอีก 10");
  });
  it("the bar is for slips that failed or are slow, only on their own side, and can be dismissed", async () => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 504 })); // Discord slow: needs a person
    submitSlip("k-fail", "/event/slip", new Blob(["x"]), { orderId: "o1" }, "A1");
    await settle();
    expect(slipStatus("k-fail")).toMatchObject({ status: "failed", reason: "unsure" });
    expect(pendingSlips("EVENT").map((x) => x.label)).toContain("A1");
    expect(pendingSlips("SHOP").map((x) => x.label)).not.toContain("A1"); // the restaurant screen does not show booth slips
    vi.stubGlobal("fetch", () => new Promise((r) => setTimeout(() => r(new Response("{}", { status: 200 })), 150))); // slow: sending
    submitSlip("k-slow", "/shop/slip", new Blob(["x"]), { orderId: "o2" }, "#7");
    expect(pendingSlips("SHOP").map((x) => x.label)).not.toContain("#7"); // a normal send is not worth a bar
    expect(pendingSlips("SHOP", Date.now() + 6000).map((x) => x.label)).toContain("#7"); // slower than 5 s is
    dismissSlip("k-fail"); dismissSlip("k-slow");
    await new Promise((r) => setTimeout(r, 200)); // let the slow one finish so it does not hold up the next test
    expect(pendingSlips("EVENT", Date.now() + 99999)).toHaveLength(0);
  });
  it("an offline bill that is not on the server yet: the photo is not uploaded, only asked about; then uploaded once", async () => {
    let found = false; let uploads = 0; let asks = 0;
    vi.stubGlobal("fetch", async (u: string, init?: { method?: string }) => {
      if (init?.method === "POST") { uploads++; return new Response("{}", { status: 200 }); }
      asks++; expect(u).toContain("submissionId=sub-9");
      return new Response(JSON.stringify({ found }), { status: 200 });
    });
    submitSlip("sub-9", "/event/slip", new Blob(["photo"]), { boothId: "b", submissionId: "sub-9" }, "2-01");
    await settle();
    expect(slipStatus("sub-9")).toMatchObject({ status: "waiting", reason: "bill_not_synced" });
    retrySlip("sub-9"); await settle();
    expect(uploads).toBe(0); expect(asks).toBe(2);
    found = true; retrySlip("sub-9"); await settle();
    expect(uploads).toBe(1); expect(slipStatus("sub-9")?.status).toBe("sent");
    dismissSlip("sub-9");
  });
  it("a question about the bill that never answers: it times out and the next online slip still goes", async () => {
    // the real limit is 8 s: shorten it so the test is quick
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => { const c = new AbortController(); setTimeout(() => c.abort(new DOMException("t", "TimeoutError")), 40); return c.signal; });
    let posts = 0;
    vi.stubGlobal("fetch", (u: string, init?: { method?: string; signal?: AbortSignal }) => {
      if (init?.method === "POST") { posts++; return Promise.resolve(new Response("{}", { status: 200 })); }
      return new Promise((_, rej) => init?.signal?.addEventListener("abort", () => rej(new DOMException("t", "TimeoutError")))); // never answers
    });
    submitSlip("hang", "/event/slip", new Blob(["a"]), { boothId: "b", submissionId: "sub-h" }, "2-01");
    submitSlip("online", "/event/slip", new Blob(["b"]), { orderId: "o9" }, "A9");
    await new Promise((r) => setTimeout(r, 200));
    expect(slipStatus("hang")).toMatchObject({ status: "waiting", reason: "network" });
    expect(slipStatus("online")?.status).toBe("sent"); expect(posts).toBe(1);
    vi.restoreAllMocks(); dismissSlip("hang"); dismissSlip("online");
  });
  it("dismissing a slip that is still waiting its turn: it is never sent", async () => {
    let posts = 0;
    vi.stubGlobal("fetch", async () => { posts++; await settle(); return new Response("{}", { status: 200 }); });
    submitSlip("d1", "/shop/slip", new Blob(["a"]), { orderId: "a" }, "#1");
    submitSlip("d2", "/shop/slip", new Blob(["b"]), { orderId: "b" }, "#2");
    dismissSlip("d2");
    await new Promise((r) => setTimeout(r, 120));
    expect(posts).toBe(1); expect(slipStatus("d2")).toBeNull();
    dismissSlip("d1");
  });
  it("the room's sender deleted in Discord: its own message, not 'Discord down'", () => {
    expect(classify(410, false)).toEqual({ status: "failed", reason: "room_gone" });
    expect(slipText("failed", "room_gone").head).toContain("ถูกลบ");
  });
  it("Discord says wait (429): waits and sends again by itself; slips go one at a time", async () => {
    let active = 0, maxActive = 0;
    vi.stubGlobal("fetch", async () => { active++; maxActive = Math.max(maxActive, active); await settle(); active--; return new Response("{}", { status: 429 }); });
    submitSlip("q1", "/shop/slip", new Blob(["a"]), { orderId: "a" }, "#1");
    submitSlip("q2", "/shop/slip", new Blob(["b"]), { orderId: "b" }, "#2");
    await new Promise((r) => setTimeout(r, 120));
    expect(slipStatus("q1")).toMatchObject({ status: "waiting", reason: "busy" });
    expect(maxActive).toBe(1);
    dismissSlip("q1"); dismissSlip("q2");
  });
});
