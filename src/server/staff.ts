import "server-only";
import { randomUUID } from "node:crypto";
import { checkPin, hashPin, PIN_PATTERN } from "@/lib/pin";
import { hit, resetLimit } from "@/lib/rateLimit";
import { prisma } from "./db";
import { DomainError } from "./errors";

export type Who = { id: string; name: string };
export type Access = { role: "OWNER" | "STAFF"; area: "ALL" | "SHOP" | "EVENT" | "KITCHEN" };
export type Person = Who & Access;

const asRole = (r: string): Access["role"] => (r === "OWNER" ? "OWNER" : "STAFF");
const asArea = (a: string): Access["area"] => (a === "SHOP" || a === "EVENT" || a === "KITCHEN" ? a : "ALL");

function cleanAccess(role: string, area: string): Access {
  if (role !== "OWNER" && role !== "STAFF") throw new DomainError("INVALID", "เลือกสิทธิ์ให้ถูกต้อง");
  if (area !== "ALL" && area !== "SHOP" && area !== "EVENT" && area !== "KITCHEN") throw new DomainError("INVALID", "เลือกพื้นที่ให้ถูกต้อง");
  return { role, area: role === "OWNER" ? "ALL" : area };
}

/** Staff PINs are off until the owner adds the first person. */
export async function pinsEnabled(): Promise<boolean> {
  return (await prisma.staff.count({ where: { active: true } })) > 0;
}

export async function listStaff() {
  return prisma.staff.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], select: { id: true, name: true, active: true, role: true, area: true, deviceNo: true } });
}

function cleanName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name || name.length > 30) throw new DomainError("INVALID", "ใส่ชื่อ 1–30 ตัวอักษร");
  return name;
}

function cleanPin(pin: string): string {
  if (!PIN_PATTERN.test(pin)) throw new DomainError("INVALID", "PIN ต้องเป็นตัวเลข 6 หลัก");
  return pin;
}

/** Everyone signs in with the PIN alone, so no two active people may share one. */
async function assertPinFree(pin: string, exceptId?: string) {
  const others = await prisma.staff.findMany({ where: { active: true, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { pinHash: true } });
  for (const o of others) if (await checkPin(pin, o.pinHash)) throw new DomainError("INVALID", "PIN นี้มีคนใช้อยู่แล้ว ลองเลขอื่น");
}

const sellsAtBooths = (area: string) => area === "ALL" || area === "EVENT";

/** The lowest booth device number nobody holds, or null when all nine are taken. */
async function freeDeviceNo(): Promise<number | null> {
  const used = new Set((await prisma.staff.findMany({ where: { deviceNo: { not: null } }, select: { deviceNo: true } })).map((r) => r.deviceNo));
  for (let n = 1; n <= 9; n++) if (!used.has(n)) return n;
  return null;
}

export async function createStaff(rawName: string, pin: string, role = "STAFF", area = "ALL"): Promise<Who> {
  const name = cleanName(rawName);
  cleanPin(pin);
  const access = cleanAccess(role, area);
  const clash = await prisma.staff.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true } });
  if (clash) throw new DomainError("INVALID", "มีชื่อนี้อยู่แล้ว");
  await assertPinFree(pin);
  const deviceNo = sellsAtBooths(access.area) ? await freeDeviceNo() : null;
  return prisma.staff.create({ data: { name, pinHash: await hashPin(pin), ...access, deviceNo }, select: { id: true, name: true } });
}

export async function resetStaffPin(id: string, pin: string): Promise<void> {
  cleanPin(pin);
  await assertPinFree(pin, id);
  const r = await prisma.staff.updateMany({ where: { id }, data: { pinHash: await hashPin(pin) } });
  if (r.count === 0) throw new DomainError("NOT_FOUND", "ไม่พบพนักงานคนนี้");
}

export async function setStaffAccess(id: string, role: string, area: string): Promise<void> {
  const access = cleanAccess(role, area);
  const r = await prisma.staff.updateMany({ where: { id }, data: access });
  if (r.count === 0) throw new DomainError("NOT_FOUND", "ไม่พบพนักงานคนนี้");
}

/** Remove a person for good. Past bills and the audit trail keep their copied name, so history still reads right. */
export async function deleteStaff(id: string): Promise<void> {
  const r = await prisma.staff.deleteMany({ where: { id } });
  if (r.count === 0) throw new DomainError("NOT_FOUND", "ไม่พบพนักงานคนนี้");
}

/** Owner sets (or clears) a seller's booth device number. One number, one person. */
export async function setStaffDeviceNo(id: string, deviceNo: number | null): Promise<void> {
  if (deviceNo !== null && (!Number.isInteger(deviceNo) || deviceNo < 1 || deviceNo > 9)) throw new DomainError("INVALID", "เลขเครื่องต้องเป็น 1–9");
  if (deviceNo !== null) {
    const holder = await prisma.staff.findFirst({ where: { deviceNo, id: { not: id } }, select: { name: true } });
    if (holder) throw new DomainError("INVALID", `เลขเครื่อง ${deviceNo} เป็นของ ${holder.name} แล้ว`);
  }
  try {
    const r = await prisma.staff.updateMany({ where: { id }, data: { deviceNo } });
    if (r.count === 0) throw new DomainError("NOT_FOUND", "ไม่พบพนักงานคนนี้");
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw new DomainError("INVALID", "เลขเครื่องนี้มีคนใช้แล้ว");
    throw e;
  }
}

/** This seller's number, plus every number held by anyone (a shared-password device must not pick one of those). */
export async function deviceNumbers(staffId: string | null): Promise<{ mine: number | null; taken: number[] }> {
  const rows = await prisma.staff.findMany({ where: { deviceNo: { not: null } }, select: { id: true, deviceNo: true } });
  return { mine: rows.find((r) => r.id === staffId)?.deviceNo ?? null, taken: rows.map((r) => r.deviceNo!).sort() };
}

export async function setStaffActive(id: string, active: boolean): Promise<void> {
  // A switched-off person gives their number back, so it can go to someone else.
  const r = await prisma.staff.updateMany({ where: { id }, data: active ? { active } : { active, deviceNo: null } });
  if (r.count === 0) throw new DomainError("NOT_FOUND", "ไม่พบพนักงานคนนี้");
}

/**
 * Find who a PIN belongs to. `key` identifies the device (its IP): ten wrong tries lock that device for
 * ten minutes (counted in this server's memory, so on serverless it slows guessing rather than stopping it).
 */
export async function verifyPin(pin: string, key: string): Promise<Person> {
  const limit = `pin:${key}`;
  if (!hit(limit, 10, 10 * 60_000)) throw new DomainError("INVALID", "ใส่ PIN ผิดหลายครั้ง รอ 10 นาทีแล้วลองใหม่");
  const people = await prisma.staff.findMany({ where: { active: true }, select: { id: true, name: true, pinHash: true, role: true, area: true } });
  let found: Person | null = null;
  for (const p of people) if ((await checkPin(pin, p.pinHash)) && !found) found = { id: p.id, name: p.name, role: asRole(p.role), area: asArea(p.area) };
  if (!found) throw new DomainError("INVALID", "PIN ไม่ถูกต้อง");
  resetLimit(limit);
  return found;
}

/**
 * A booth seller (someone with a device number) is signed in on ONE device at a time: signing in again anywhere makes every
 * earlier sign-in stale. Returns the id to put in the new cookie, or null for people this rule does not apply to.
 */
export async function beginStaffSession(id: string): Promise<string | null> {
  const p = await prisma.staff.findUnique({ where: { id }, select: { deviceNo: true } });
  if (!p || p.deviceNo === null) return null;
  const sid = randomUUID();
  await prisma.staff.update({ where: { id }, data: { sessionId: sid } });
  return sid;
}

/** Still an active person, and what they may do now? (A cookie must stop working once the owner switches someone off, or once a newer sign-in on another device replaced it.) */
export async function stillActive(id: string, sid?: string | null, allowReplaced = false): Promise<Person | null> {
  const p = await prisma.staff.findFirst({ where: { id, active: true }, select: { id: true, name: true, role: true, area: true, deviceNo: true, sessionId: true } });
  if (!p) return null;
  if (!allowReplaced && p.deviceNo !== null && p.sessionId !== null && (sid ?? null) !== p.sessionId) return null;
  return { id: p.id, name: p.name, role: asRole(p.role), area: asArea(p.area) };
}
