import "server-only";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

export const PIN_PATTERN = /^\d{4,6}$/;

function derive(pin: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(pin, salt, 32, (err, key) => (err ? reject(err) : resolve(key))));
}

/** "scrypt$<salt>$<hash>" - a per-person random salt, so equal PINs never look equal. */
export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${(await derive(pin, salt)).toString("hex")}`;
}

export async function checkPin(pin: string, stored: string): Promise<boolean> {
  const [kind, saltHex, hashHex] = stored.split("$");
  if (kind !== "scrypt" || !saltHex || !hashHex) return false;
  const want = Buffer.from(hashHex, "hex");
  const got = await derive(pin, Buffer.from(saltHex, "hex"));
  return want.length === got.length && timingSafeEqual(want, got);
}
