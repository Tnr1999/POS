import { generateKeyPairSync, sign } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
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
    expect(ROOMS.map((r) => r.name)).toEqual(["🚨┃เตือนด่วน", "📊┃สรุปยอด", "🍻┃ขายบูธ", "🍽️┃ขายร้าน", "🧾┃สลิป", "🍳┃ครัว", "🍸┃บาร์"]);
    expect(ROOMS.map((r) => r.category)).toEqual(["OWNER", "OWNER", "SALES", "SALES", "SALES", "BACK", "BACK"]);
    expect(ROLES).toEqual(["เจ้าของ", "ผู้จัดการ", "พนักงานขาย", "ครัว", "บาร์"]);
  });
  it("shuts everyone out and lets in only the proposed roles (owner sees every room)", () => {
    for (const r of ROOMS) expect(seen(r.name)[0]).toEqual({ id: "G", type: 0, allow: "0", deny: "1024" });
    const who = (room: string) => seen(room).filter((o) => o.type === 0 && o.id !== "G").map((o) => o.id).sort();
    expect(who("🚨┃เตือนด่วน")).toEqual(["r0", "r1"]);
    expect(who("📊┃สรุปยอด")).toEqual(["r0"]);
    expect(who("🍻┃ขายบูธ")).toEqual(["r0", "r1"]);
    expect(who("🍽️┃ขายร้าน")).toEqual(["r0", "r1"]);
    expect(who("🧾┃สลิป")).toEqual(["r0", "r1", "r2"]);
    expect(who("🍳┃ครัว")).toEqual(["r0", "r3"]);
    expect(who("🍸┃บาร์")).toEqual(["r0", "r4"]);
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


/* ---- pressing "ตั้งห้อง Discord" against rooms an earlier version made ---- */
type Ch = { id: string; name: string; type: number; parent_id?: string | null; ow?: unknown };
function fakeDiscord(initial: Ch[], hooks: Record<string, { id: string; name: string; token: string }[]> = {}) {
  const st = { channels: [...initial], hooks, log: [] as string[], n: 5000 };
  const roles = ["เจ้าของ", "ผู้จัดการ", "พนักงานขาย", "ครัว", "บาร์"].map((name, i) => ({ id: `r${i}`, name }));
  const fetchFake = async (url: string, init: { method?: string; body?: string }) => {
    const path = new URL(url).pathname.replace("/api/v10", "");
    const method = init.method ?? "GET"; const body = init.body ? JSON.parse(init.body) : undefined;
    st.log.push(`${method} ${path}`);
    const ok = (v: unknown) => new Response(JSON.stringify(v), { status: 200 });
    if (path === "/guilds/G/roles") return ok(roles);
    if (path === "/guilds/G/channels" && method === "GET") return ok(st.channels);
    if (path === "/guilds/G/channels") { const c = { id: String(++st.n), name: body.name, type: body.type, parent_id: body.parent_id ?? null, ow: body.permission_overwrites }; st.channels.push(c); return ok(c); }
    let m = path.match(/^\/channels\/(\d+)$/);
    if (m && method === "PATCH") { const c = st.channels.find((x) => x.id === m![1])!; Object.assign(c, body); return ok(c); }
    m = path.match(/^\/channels\/(\d+)\/webhooks$/);
    if (m) { st.hooks[m[1]] ??= []; if (method === "POST") { st.hooks[m[1]].push({ id: `h${++st.n}`, name: body.name, token: "t" }); return ok(st.hooks[m[1]].at(-1)); } return ok(st.hooks[m[1]]); }
    if (path.includes("/commands")) return ok([]);
    return new Response("{}", { status: 404 });
  };
  return { st, fetchFake };
}

describe("setup against existing rooms", () => {
  const old = (names: string[]): Ch[] => names.map((name, i) => ({ id: String(100 + i), name, type: 0, parent_id: null }));
  const oldNames = ["เตือนด่วน", "สรุปยอด", "ขายบูธ", "ขายร้าน", "สลิป", "kitchen", "bar"];
  const setupWith = async (f: ReturnType<typeof fakeDiscord>) => {
    vi.stubGlobal("fetch", f.fetchFake);
    vi.stubEnv("DISCORD_BOT_TOKEN", "x"); vi.stubEnv("DISCORD_APPLICATION_ID", "BOT"); vi.stubEnv("DISCORD_GUILD_ID", "G"); vi.stubEnv("DISCORD_API_BASE", "http://discord.test/api/v10");
    const { setupGuild } = await import("@/server/discordBot");
    return setupGuild();
  };
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it("renames the seven old rooms and moves them into groups; nothing duplicated, deleted or re-permissioned", async () => {
    const hooks = { "105": [{ id: "hk", name: "POS", token: "tk" }] };
    const f = fakeDiscord(old(oldNames), hooks);
    await setupWith(f);
    const rooms = f.st.channels.filter((c) => c.type === 0);
    expect(rooms.map((c) => c.id)).toEqual(["100", "101", "102", "103", "104", "105", "106"]); // the same rooms
    expect(rooms.map((c) => c.name)).toEqual(ROOMS.map((r) => r.name));
    const cats = f.st.channels.filter((c) => c.type === 4);
    expect(cats.map((c) => c.name).sort()).toEqual(["ยอดขาย", "สำหรับเจ้าของ", "หลังร้าน"].sort());
    const parentName = (c: Ch) => cats.find((g) => g.id === c.parent_id)?.name;
    expect(rooms.map(parentName)).toEqual(["สำหรับเจ้าของ", "สำหรับเจ้าของ", "ยอดขาย", "ยอดขาย", "ยอดขาย", "หลังร้าน", "หลังร้าน"]);
    expect(f.st.log.filter((l) => l.startsWith("DELETE"))).toEqual([]);
    expect(f.st.log.filter((l) => l.startsWith("POST /guilds/G/channels")).length).toBe(3); // only the three groups
    expect(f.st.hooks["105"]).toEqual(hooks["105"]); // the kitchen room kept its link (webhooks belong to the room, not its name)
  });
  it("pressing again changes nothing", async () => {
    const f = fakeDiscord(old(oldNames));
    await setupWith(f);
    const after = JSON.stringify(f.st.channels), hooks = JSON.stringify(f.st.hooks);
    f.st.log.length = 0;
    const second = await setupWith(f);
    expect(JSON.stringify(f.st.channels)).toBe(after); expect(JSON.stringify(f.st.hooks)).toBe(hooks);
    expect(f.st.log.filter((l) => l.startsWith("PATCH") || (l.startsWith("POST") && !l.includes("/commands")))).toEqual([]);
    expect(second.made).toEqual([]);
  });
  it("a fresh server gets groups, icon names and the same permission rules", async () => {
    const f = fakeDiscord([]);
    await setupWith(f);
    const rooms = f.st.channels.filter((c) => c.type === 0);
    expect(rooms.map((c) => c.name)).toEqual(ROOMS.map((r) => r.name));
    const alert = rooms[0].ow as { id: string; deny: string }[];
    expect(alert[0]).toEqual({ id: "G", type: 0, allow: "0", deny: "1024" }); // everyone shut out
    expect(rooms.every((c) => !!c.parent_id)).toBe(true);
  });
  it("finds a room whether Discord hands the name back with or without the emoji variation mark", async () => {
    const f = fakeDiscord([{ id: "9", name: "🍽┃ขายร้าน", type: 0 }]);
    await setupWith(f);
    expect(f.st.channels.filter((c) => c.type === 0 && c.name.includes("ขายร้าน"))).toHaveLength(1);
  });
});
