import "server-only";
import { checkPin, hashPin, PIN_PATTERN } from "@/lib/pin";
import { hit, resetLimit } from "@/lib/rateLimit";
import { prisma } from "./db";
import { DomainError } from "./errors";

export type Who = { id: string; name: string };

/** Staff PINs are off until the owner adds the first person. */
export async function pinsEnabled(): Promise<boolean> {
  return (await prisma.staff.count({ where: { active: true } })) > 0;
}

export async function listStaff() {
  return prisma.staff.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], select: { id: true, name: true, active: true } });
}

function cleanName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name || name.length > 30) throw new DomainError("INVALID", "ใส่ชื่อ 1–30 ตัวอักษร");
  return name;
}

function cleanPin(pin: string): string {
  if (!PIN_PATTERN.test(pin)) throw new DomainError("INVALID", "PIN ต้องเป็นตัวเลข 4–6 หลัก");
  return pin;
}

/** Everyone signs in with the PIN alone, so no two active people may share one. */
async function assertPinFree(pin: string, exceptId?: string) {
  const others = await prisma.staff.findMany({ where: { active: true, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { pinHash: true } });
  for (const o of others) if (await checkPin(pin, o.pinHash)) throw new DomainError("INVALID", "PIN นี้มีคนใช้อยู่แล้ว ลองเลขอื่น");
}

export async function createStaff(rawName: string, pin: string): Promise<Who> {
  const name = cleanName(rawName);
  cleanPin(pin);
  const clash = await prisma.staff.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true } });
  if (clash) throw new DomainError("INVALID", "มีชื่อนี้อยู่แล้ว");
  await assertPinFree(pin);
  return prisma.staff.create({ data: { name, pinHash: await hashPin(pin) }, select: { id: true, name: true } });
}

export async function resetStaffPin(id: string, pin: string): Promise<void> {
  cleanPin(pin);
  await assertPinFree(pin, id);
  const r = await prisma.staff.updateMany({ where: { id }, data: { pinHash: await hashPin(pin) } });
  if (r.count === 0) throw new DomainError("NOT_FOUND", "ไม่พบพนักงานคนนี้");
}

export async function setStaffActive(id: string, active: boolean): Promise<void> {
  const r = await prisma.staff.updateMany({ where: { id }, data: { active } });
  if (r.count === 0) throw new DomainError("NOT_FOUND", "ไม่พบพนักงานคนนี้");
}

/**
 * Find who a PIN belongs to. `key` identifies the device (its IP): ten wrong tries lock that device for
 * ten minutes (counted in this server's memory, so on serverless it slows guessing rather than stopping it).
 */
export async function verifyPin(pin: string, key: string): Promise<Who> {
  const limit = `pin:${key}`;
  if (!hit(limit, 10, 10 * 60_000)) throw new DomainError("INVALID", "ใส่ PIN ผิดหลายครั้ง รอ 10 นาทีแล้วลองใหม่");
  const people = await prisma.staff.findMany({ where: { active: true }, select: { id: true, name: true, pinHash: true } });
  let found: Who | null = null;
  for (const p of people) if ((await checkPin(pin, p.pinHash)) && !found) found = { id: p.id, name: p.name };
  if (!found) throw new DomainError("INVALID", "PIN ไม่ถูกต้อง");
  resetLimit(limit);
  return found;
}

/** Still an active person? (A signed-in cookie must stop working once the owner switches someone off.) */
export async function stillActive(id: string): Promise<Who | null> {
  return prisma.staff.findFirst({ where: { id, active: true }, select: { id: true, name: true } });
}
