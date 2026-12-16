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

/** Names shown on the till's "who are you?" screen. */
export async function activeStaff(): Promise<Who[]> {
  return prisma.staff.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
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

export async function createStaff(rawName: string, pin: string): Promise<Who> {
  const name = cleanName(rawName);
  cleanPin(pin);
  const clash = await prisma.staff.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true } });
  if (clash) throw new DomainError("INVALID", "มีชื่อนี้อยู่แล้ว");
  const s = await prisma.staff.create({ data: { name, pinHash: await hashPin(pin) }, select: { id: true, name: true } });
  return s;
}

export async function resetStaffPin(id: string, pin: string): Promise<void> {
  cleanPin(pin);
  const r = await prisma.staff.updateMany({ where: { id }, data: { pinHash: await hashPin(pin) } });
  if (r.count === 0) throw new DomainError("NOT_FOUND", "ไม่พบพนักงานคนนี้");
  resetLimit(`pin:${id}`);
}

export async function setStaffActive(id: string, active: boolean): Promise<void> {
  const r = await prisma.staff.updateMany({ where: { id }, data: { active } });
  if (r.count === 0) throw new DomainError("NOT_FOUND", "ไม่พบพนักงานคนนี้");
}

/**
 * Check a typed PIN for one person. Five wrong tries lock that person for ten minutes
 * (counted in this server's memory, so on serverless it slows guessing rather than stopping it).
 */
export async function verifyStaffPin(id: string, pin: string): Promise<Who> {
  const key = `pin:${id}`;
  if (!hit(key, 5, 10 * 60_000)) throw new DomainError("INVALID", "ใส่ PIN ผิดหลายครั้ง รอ 10 นาทีแล้วลองใหม่");
  const s = await prisma.staff.findFirst({ where: { id, active: true }, select: { id: true, name: true, pinHash: true } });
  // Do the (slow) hash even for an unknown id so the answer takes the same time.
  const ok = await checkPin(pin, s?.pinHash ?? "scrypt$00$00");
  if (!s || !ok) throw new DomainError("INVALID", "PIN ไม่ถูกต้อง");
  resetLimit(key);
  return { id: s.id, name: s.name };
}

/** Still an active person? (A signed-in cookie must stop working once the owner switches someone off.) */
export async function stillActive(id: string): Promise<Who | null> {
  return prisma.staff.findFirst({ where: { id, active: true }, select: { id: true, name: true } });
}
