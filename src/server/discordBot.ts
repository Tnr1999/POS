import "server-only";
import { prisma } from "./db";
import { salesReport, todayInShop } from "./reports";
import { CATEGORIES, COMMANDS, OWNER_ROLE, normName, roomForChannel, ROLES, ROOMS, overwritesFor, salesText, stockText, type RoomKind } from "@/lib/discordBot";
import { LOW_STOCK } from "@/lib/stock";

/**
 * Discord bot, kept small: it answers two read-only commands over HTTP (no bot left running) and sets up the rooms and roles once.
 * Keys live only in the server environment (never in code, logs or chat):
 *   DISCORD_BOT_TOKEN, DISCORD_APPLICATION_ID, DISCORD_PUBLIC_KEY, DISCORD_GUILD_ID
 * Bot permissions needed: Manage Roles, Manage Channels, Manage Webhooks (not Administrator).
 */
const API = () => process.env.DISCORD_API_BASE || "https://discord.com/api/v10";
const env = (k: string) => process.env[k] || "";
export const botKeys = ["DISCORD_BOT_TOKEN", "DISCORD_APPLICATION_ID", "DISCORD_PUBLIC_KEY", "DISCORD_GUILD_ID"] as const;
export const missingBotKeys = () => botKeys.filter((k) => !env(k));

async function rest<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API()}${path}`, {
    method,
    headers: { authorization: `Bot ${env("DISCORD_BOT_TOKEN")}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Discord ${method} ${path.replace(/\/\d+/g, "/:id")} ${res.status}`); // never the token or a link
  return (res.status === 204 ? undefined : await res.json()) as T;
}

type Role = { id: string; name: string };
type Channel = { id: string; name: string; type: number; parent_id?: string | null };
type Hook = { id: string; name: string; token?: string };

/** Make the rooms and roles. Adds what is missing; a room made by an earlier version (plain name) is renamed and moved into its group, never duplicated or deleted, so pressing it again changes nothing. Webhooks belong to the room, so they keep working through a rename. */
export async function setupGuild(): Promise<{ made: string[]; had: string[] }> {
  const guild = env("DISCORD_GUILD_ID");
  const made: string[] = [], had: string[] = [];
  const roles = await rest<Role[]>("GET", `/guilds/${guild}/roles`);
  const roleIds: Record<string, string> = {};
  for (const name of ROLES) {
    const hit = roles.find((r) => r.name === name);
    if (hit) { roleIds[name] = hit.id; had.push(`Role ${name}`); continue; }
    roleIds[name] = (await rest<Role>("POST", `/guilds/${guild}/roles`, { name, mentionable: false, permissions: "0" })).id;
    made.push(`Role ${name}`);
  }
  const channels = await rest<Channel[]>("GET", `/guilds/${guild}/channels`);
  // Groups (categories) carry no permission rules of their own: every room keeps its own, so a group never lets anyone see more.
  const groupIds: Record<string, string> = {};
  for (const [key, name] of Object.entries(CATEGORIES)) {
    let g = channels.find((c) => c.type === 4 && normName(c.name) === name);
    if (g) had.push(`หมวด ${name}`);
    else { g = await rest<Channel>("POST", `/guilds/${guild}/channels`, { name, type: 4 }); made.push(`หมวด ${name}`); }
    groupIds[key] = g.id;
  }
  for (const room of ROOMS) {
    const mine = channels.filter((c) => c.type === 0 && roomForChannel(c.name)?.kind === room.kind);
    let ch = mine.find((c) => normName(c.name) === normName(room.name)) ?? mine[0]; // the new name first, else the one an earlier version made
    if (ch) {
      const patch: Record<string, string> = {};
      if (normName(ch.name) !== normName(room.name)) patch.name = room.name;
      if (ch.parent_id !== groupIds[room.category]) patch.parent_id = groupIds[room.category];
      if (Object.keys(patch).length > 0) { await rest("PATCH", `/channels/${ch.id}`, patch); made.push(`ห้อง ${room.name} (ปรับชื่อ/หมวด)`); }
      else had.push(`ห้อง ${room.name}`);
    } else {
      ch = await rest<Channel>("POST", `/guilds/${guild}/channels`, {
        name: room.name, type: 0, topic: room.topic, parent_id: groupIds[room.category], permission_overwrites: overwritesFor(room, roleIds, guild, env("DISCORD_APPLICATION_ID")),
      });
      made.push(`ห้อง ${room.name}`);
    }
    if (room.kind !== "SLIP") {
      const hooks = await rest<Hook[]>("GET", `/channels/${ch.id}/webhooks`);
      if (!hooks.some((h) => h.name === "POS")) { await rest<Hook>("POST", `/channels/${ch.id}/webhooks`, { name: "POS" }); made.push(`ตัวส่งข้อความห้อง ${room.name}`); }
    }
  }
  await rest("PUT", `/applications/${env("DISCORD_APPLICATION_ID")}/guilds/${guild}/commands`, COMMANDS);
  hookCache.clear();
  return { made, had };
}

/* ---- webhook links found through the bot, so nobody copies a link room by room (a link set in the environment wins) ---- */
const hookCache = new Map<RoomKind, { url: string | null; at: number }>();
export async function resolveWebhook(kind: RoomKind): Promise<string | undefined> {
  const set = env(`DISCORD_WEBHOOK_${kind}`);
  if (set) return set;
  if (!env("DISCORD_BOT_TOKEN") || !env("DISCORD_GUILD_ID")) return undefined;
  const c = hookCache.get(kind);
  if (c && Date.now() - c.at < 10 * 60_000) return c.url ?? undefined;
  let url: string | null = null;
  try {
    const room = ROOMS.find((r) => r.kind === kind)!;
    const ch = (await rest<Channel[]>("GET", `/guilds/${env("DISCORD_GUILD_ID")}/channels`)).find((x) => x.type === 0 && roomForChannel(x.name)?.kind === room.kind);
    const h = ch ? (await rest<Hook[]>("GET", `/channels/${ch.id}/webhooks`)).find((x) => x.name === "POS" && x.token) : undefined;
    if (ch && h) url = `${API()}/webhooks/${h.id}/${h.token}`;
  } catch { /* not found now: try again later */ }
  hookCache.set(kind, { url, at: Date.now() - (url ? 0 : 9 * 60_000) }); // a miss is retried after a minute
  return url ?? undefined;
}

/* ---- commands ---- */
let ownerRole: { id: string | null; at: number } | null = null;
async function ownerRoleId(): Promise<string | null> {
  if (ownerRole && Date.now() - ownerRole.at < 5 * 60_000) return ownerRole.id;
  try {
    const id = (await rest<Role[]>("GET", `/guilds/${env("DISCORD_GUILD_ID")}/roles`)).find((r) => r.name === OWNER_ROLE)?.id ?? null;
    ownerRole = { id, at: Date.now() };
    return id;
  } catch { return null; }
}

type Interaction = { type: number; guild_id?: string; data?: { name?: string }; member?: { roles?: string[] } };
const reply = (content: string) => ({ type: 4, data: { content: content.slice(0, 1990), flags: 64, allowed_mentions: { parse: [] } } }); // flags 64: only the asker sees it

export async function answer(i: Interaction): Promise<unknown> {
  if (i.type === 1) return { type: 1 };
  if (i.type !== 2) return reply("ทำไม่ได้");
  const role = await ownerRoleId();
  if (!i.guild_id || i.guild_id !== env("DISCORD_GUILD_ID") || !role || !i.member?.roles?.includes(role)) return reply("คำสั่งนี้ใช้ได้เฉพาะเจ้าของ");
  try {
    if (i.data?.name === "ยอดวันนี้") {
      const day = todayInShop();
      const [booth, shop] = await Promise.all([salesReport(day, day, undefined, "event"), salesReport(day, day, undefined, "shop")]);
      return reply(salesText(day, booth, shop));
    }
    if (i.data?.name === "สต็อก") {
      const rows = await prisma.menuItem.findMany({ where: { trackStock: true, active: true }, orderBy: [{ stock: "asc" }, { name: "asc" }], select: { name: true, stock: true, booth: { select: { name: true } } } });
      return reply(stockText(rows.map((r) => ({ name: r.name, stock: r.stock, where: r.booth?.name ?? null })), LOW_STOCK));
    }
  } catch { return reply("ดึงข้อมูลไม่ได้ ลองใหม่อีกครั้ง"); }
  return reply("ไม่รู้จักคำสั่งนี้");
}
