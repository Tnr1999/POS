"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/forms";
import { normalizePromptPayId } from "@/lib/promptpay";
import { parseOptionsText } from "@/lib/options";
import { parseBaht } from "@/lib/money";
import * as catalog from "@/server/catalog";
import * as staff from "@/server/staff";
import { uploadMenuImage, type UploadResult } from "@/server/menuImages";
import { deleteImageByUrl, mockOn } from "@/server/storage";
import { prisma } from "@/server/db";
import { explain, isDomainError } from "@/server/errors";
import { requireRole } from "@/server/session";
import { missingBotKeys, setupGuild } from "@/server/discordBot";
import { isIconKey } from "@/lib/menuIcons";

const ok = (message?: string): ActionState => ({ ok: true, message });
const fail = (error: string): ActionState => ({ ok: false, error });

/** Every page an admin change can touch: both areas share the catalog, so refresh both. */
const PAGES = ["/shop", "/shop/menu", "/shop/stock", "/shop/tables", "/shop/manage", "/event", "/event/menu", "/event/stock", "/event/booths", "/event/manage", "/shop/settings", "/event/settings", "/settings"];

async function run(_path: string | string[], fn: () => Promise<void>, message?: string): Promise<ActionState> {
  try {
    await fn();
    for (const p of PAGES) revalidatePath(p);
    return ok(message);
  } catch (e) {
    if (!isDomainError(e)) console.error("admin action failed", e);
    return fail(explain(e));
  }
}

import { accessOf } from "@/lib/accessOf";
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const flag = (fd: FormData, k: string) => fd.get(k) === "on";

/* ---------------- menu ---------------- */

/** "" = no pick (guess from the name); a known key = that icon; field absent or an unknown key = leave as is. */
function iconOf(fd: FormData): string | null | undefined {
  if (!fd.has("icon")) return undefined;
  const v = text(fd, "icon");
  if (v === "") return null;
  return isIconKey(v) ? v : undefined;
}

const stationOf = (v: string) => (v === "KITCHEN" || v === "BAR" ? v : null);

export async function saveCategoryAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("OWNER");
  const name = z.string().min(1).max(40).safeParse(text(fd, "name"));
  if (!name.success) return fail("ใส่ชื่อหมวด (ไม่เกิน 40 ตัวอักษร)");
  // Station is sent only from the shop menu page; the booth page leaves it as it is.
  const st = stationOf(text(fd, "station"));
  const icon = iconOf(fd);
  return run("/shop/menu", () => catalog.saveCategory(text(fd, "id") || null, { name: name.data, ...(st ? { station: st } : {}), ...(icon !== undefined ? { icon } : {}) }), "บันทึกหมวดแล้ว");
}

export async function deleteCategoryAction(id: string): Promise<ActionState> {
  await requireRole("OWNER");
  return run("/shop/menu", () => catalog.deleteCategory(String(id)), "ลบหมวดแล้ว (เมนูในหมวดยังอยู่)");
}

const item = z.object({
  name: z.string().min(1, "ใส่ชื่อเมนู").max(60, "ชื่อยาวเกินไป"),
  description: z.string().max(200, "คำอธิบายยาวเกินไป"),
  imageUrl: z.string().max(500).refine((u) => u === "" || /^https?:\/\/\S+$/i.test(u) || (mockOn() && /^\/api\/mock-images\/[\w/.-]+$/.test(u)), "ลิงก์รูปต้องขึ้นต้นด้วย http:// หรือ https://"),
});

/** Owner only. The browser has already shrunk the photo; the server re-checks type and size before storing it. */
export async function uploadMenuImageAction(fd: FormData): Promise<UploadResult> {
  await requireRole("OWNER");
  return uploadMenuImage(fd.get("file"), text(fd, "menuId") || null);
}

export async function saveItemAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("OWNER");
  const parsed = item.safeParse({ name: text(fd, "name"), description: text(fd, "description"), imageUrl: text(fd, "imageUrl") });
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const price = parseBaht(text(fd, "price"));
  if (price === null) return fail("ราคาไม่ถูกต้อง ใส่เป็นตัวเลข เช่น 65 หรือ 65.50");
  const trackStock = flag(fd, "trackStock");
  const stockText = text(fd, "stock");
  const stock = stockText === "" ? null : Number(stockText);
  if (trackStock && stock !== null && (!Number.isInteger(stock) || stock < 0)) return fail("จำนวนสต็อกต้องเป็นจำนวนเต็มตั้งแต่ 0");

  const id = text(fd, "id") || null;
  // The restaurant's menu has no booth; an event item must belong to one.
  const area = text(fd, "area") === "event" ? "event" : "shop";
  const boothId = area === "event" ? text(fd, "boothId") : "";
  if (area === "event" && !boothId) return fail("เลือกบูธที่จะขายเมนูนี้");
  // Options exist for booth items only.
  const opts = area === "event" ? parseOptionsText(text(fd, "options")) : { ok: true as const, groups: [] };
  if (!opts.ok) return fail(opts.error);
  const before = id ? (await prisma.menuItem.findUnique({ where: { id }, select: { imageUrl: true } }))?.imageUrl ?? null : null;
  return run("/shop/stock", async () => {
    const savedId = await catalog.saveItem(id, {
      name: parsed.data.name,
      description: parsed.data.description || null,
      imageUrl: parsed.data.imageUrl || null,
      price,
      categoryId: text(fd, "categoryId") || null,
      ...(iconOf(fd) !== undefined ? { icon: iconOf(fd) } : {}),
      // Shop items only: "" = follow the category. Booth items have no kitchen, so the column is left alone.
      ...(area === "shop" && fd.has("station") ? { station: stationOf(text(fd, "station")) } : {}),
      boothId: boothId || null,
      active: flag(fd, "active"),
      trackStock,
      options: opts.groups,
    });
    if (trackStock && stock !== null) await catalog.changeStock(savedId, "ADJUST", stock, "ตั้งจากหน้าเมนู");
    // Replaced or removed photo: drop the old file (only ever one of ours; best effort).
    if (before && before !== (parsed.data.imageUrl || null)) await deleteImageByUrl(before);
  }, "บันทึกเมนูแล้ว");
}

/** The on/off-sale switch in the menu list: flips only `active`, nothing else about the item. */
export async function setItemActiveAction(id: string, active: boolean): Promise<ActionState> {
  await requireRole("OWNER");
  return run("/shop/menu", async () => {
    await prisma.menuItem.update({ where: { id: String(id) }, data: { active: !!active } });
  }, active ? "เปิดขายแล้ว" : "ปิดขายแล้ว");
}

/** The "จัดลำดับ" sheet: the new order of some dishes of the shop menu (boothId "") or of one booth's menu. */
export async function reorderMenuAction(boothId: string, ids: string[]): Promise<ActionState> {
  await requireRole("OWNER");
  const parsed = z.object({ boothId: z.string().max(60), ids: z.array(z.string().max(60)).min(1).max(500) }).safeParse({ boothId, ids });
  if (!parsed.success) return fail("ลำดับไม่ถูกต้อง");
  return run("/shop/menu", () => catalog.reorderMenu(parsed.data.boothId || null, parsed.data.ids), "บันทึกลำดับแล้ว");
}

export async function deleteItemAction(id: string): Promise<ActionState> {
  await requireRole("OWNER");
  return run("/shop/stock", async () => {
    const before = (await prisma.menuItem.findUnique({ where: { id: String(id) }, select: { imageUrl: true } }))?.imageUrl ?? null;
    await catalog.deleteItem(String(id));
    await deleteImageByUrl(before);
  }, "ลบเมนูแล้ว");
}

/* ---------------- booths ---------------- */

const boothInput = z.object({
  name: z.string().min(1, "ใส่ชื่อบูธ").max(30, "ชื่อยาวเกินไป"),
  prefix: z.string().max(2, "ตัวอักษรนำหน้าคิวไม่เกิน 2 ตัว").regex(/^[A-Za-z0-9ก-ฮ]*$/, "ตัวอักษรนำหน้าคิวใช้ได้เฉพาะตัวอักษรหรือตัวเลข"),
});

export async function saveBoothAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("OWNER");
  const b = boothInput.safeParse({ name: text(fd, "name"), prefix: text(fd, "prefix").toUpperCase() });
  if (!b.success) return fail(b.error.issues[0].message);
  const id = text(fd, "id") || null;
  return run("/event/booths", () => catalog.saveBooth(id, { ...b.data, active: id ? flag(fd, "active") : true }), "บันทึกบูธแล้ว");
}

export async function deleteBoothAction(id: string): Promise<ActionState> {
  await requireRole("OWNER");
  return run("/event/booths", () => catalog.deleteBooth(String(id)), "ลบบูธแล้ว");
}

/* ---------------- tables ---------------- */

const tableName = z.string().min(1, "ใส่ชื่อโต๊ะ").max(30, "ชื่อยาวเกินไป");

export async function createTableAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("OWNER");
  const n = tableName.safeParse(text(fd, "name"));
  if (!n.success) return fail(n.error.issues[0].message);
  return run("/shop/tables", () => catalog.createTable(n.data), "เพิ่มโต๊ะแล้ว");
}

export async function renameTableAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("OWNER");
  const n = tableName.safeParse(text(fd, "name"));
  if (!n.success) return fail(n.error.issues[0].message);
  return run("/shop/tables", () => catalog.renameTable(text(fd, "id"), n.data), "เปลี่ยนชื่อแล้ว");
}

export async function deleteTableAction(id: string): Promise<ActionState> {
  await requireRole("OWNER");
  return run("/shop/tables", () => catalog.deleteTable(String(id)), "ลบโต๊ะแล้ว");
}

export async function rotateTableAction(id: string): Promise<ActionState> {
  await requireRole("OWNER");
  return run("/shop/tables", () => catalog.rotateTableToken(String(id)), "ออก QR ใหม่แล้ว — QR เดิมใช้ไม่ได้อีก");
}

/* ---------------- stock ---------------- */

export async function stockAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("OWNER");
  const m = text(fd, "mode");
  const mode = m === "ADJUST" ? "ADJUST" : m === "TAKE" ? "TAKE" : "RESTOCK";
  const value = Number(text(fd, "value"));
  if (text(fd, "value") === "" || !Number.isInteger(value) || value < 0) return fail("ใส่จำนวนเป็นเลขจำนวนเต็ม");
  return run("/shop/stock", () => catalog.changeStock(text(fd, "menuItemId"), mode, value, text(fd, "note")), mode === "RESTOCK" ? "เติมสต็อกแล้ว" : "ปรับสต็อกแล้ว");
}

/* ---------------- shop settings ---------------- */

const pct = (s: string) => {
  if (s === "") return 0;
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(s)) return null;
  const bp = Math.round(Number(s) * 100);
  return bp <= 3000 ? bp : null;
};

export async function saveSettingsAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("OWNER");
  const name = z.string().min(1).max(60).safeParse(text(fd, "name"));
  if (!name.success) return fail("ใส่ชื่อร้าน");
  const serviceBp = pct(text(fd, "service"));
  if (serviceBp === null) return fail("ค่าบริการต้องเป็น % ระหว่าง 0–30");
  const pp = text(fd, "promptPayId");
  if (pp && !normalizePromptPayId(pp)) return fail("เลขพร้อมเพย์ต้องเป็นเบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน/ภาษี 13 หลัก");
  return run("/settings", () => catalog.updateShop({
    name: name.data,
    serviceBp,
    promptPayId: pp ? pp.replace(/\D/g, "") : null,
    receiptFooter: text(fd, "footer").slice(0, 120) || null,
  }), "บันทึกการตั้งค่าแล้ว");
}

/* ---------------- Discord: rooms and roles, once ---------------- */

export async function setupDiscordAction(): Promise<ActionState> {
  await requireRole("OWNER");
  const gone = missingBotKeys();
  if (gone.length > 0) return fail(`ยังไม่ได้ตั้งค่าบน Vercel: ${gone.join(", ")}`);
  try {
    const r = await setupGuild();
    return ok(r.made.length === 0 ? "ห้องกับ Role ครบอยู่แล้ว ไม่ได้สร้างอะไรเพิ่ม" : `สร้างแล้ว: Role ${r.made.filter((x) => x.startsWith("Role")).length} · ห้อง ${r.made.filter((x) => x.startsWith("ห้อง")).length} · ตัวส่งข้อความ ${r.made.filter((x) => x.startsWith("ตัวส่ง")).length}`);
  } catch (e) {
    console.error("discord setup failed", e instanceof Error ? e.message : "?");
    return fail("ตั้งห้องไม่สำเร็จ ตรวจว่าบอทอยู่ในเซิร์ฟเวอร์และมีสิทธิ์จัดการ Role ห้อง และ Webhook");
  }
}

/* ---------------- staff PINs ---------------- */

const STAFF_PAGES = ["/shop/settings", "/event/settings", "/settings/staff", "/event", "/shop"];

async function runStaff(fn: () => Promise<void>, message: string): Promise<ActionState> {
  try {
    await fn();
    for (const p of STAFF_PAGES) revalidatePath(p);
    return ok(message);
  } catch (e) {
    if (!isDomainError(e)) console.error("staff action failed", e);
    return fail(explain(e));
  }
}

export async function createStaffAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("OWNER");
  return runStaff(async () => { const ac = accessOf((k) => text(fd, k)); await staff.createStaff(text(fd, "name"), text(fd, "pin"), ac.role, ac.area, text(fd, "username")); }, "เพิ่มพนักงานแล้ว");
}

export async function resetPinAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("OWNER");
  return runStaff(() => staff.resetStaffPin(text(fd, "id"), text(fd, "pin")), "เปลี่ยน PIN แล้ว");
}

export async function setAccessAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("OWNER");
  const ac = accessOf((k) => text(fd, k));
  return runStaff(() => staff.setStaffAccess(text(fd, "id"), ac.role, ac.area), "เปลี่ยนสิทธิ์แล้ว");
}

export async function setStaffDeviceNoAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("OWNER");
  const raw = text(fd, "deviceNo");
  return runStaff(() => staff.setStaffDeviceNo(text(fd, "id"), raw === "" ? null : Number(raw)), "บันทึกเลขเครื่องแล้ว");
}

export async function setUsernameAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  await requireRole("OWNER");
  return runStaff(() => staff.setStaffUsername(text(fd, "id"), text(fd, "username")), "เปลี่ยน user แล้ว (ถ้าคนนี้ล็อกอินอยู่ จะหลุดและต้องเข้าด้วย user ใหม่)");
}

export async function deleteStaffAction(id: string): Promise<ActionState> {
  await requireRole("OWNER");
  return runStaff(() => staff.deleteStaff(String(id)), "ลบพนักงานแล้ว");
}

export async function setStaffActiveAction(id: string, active: boolean): Promise<ActionState> {
  await requireRole("OWNER");
  return runStaff(() => staff.setStaffActive(String(id), !!active), active ? "เปิดใช้งานแล้ว" : "ปิดการใช้งานแล้ว");
}
