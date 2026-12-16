import "server-only";
import type { Shop } from "@/generated/prisma/client";
import { prisma, type Tx } from "./db";

/** The single settings row, created with defaults the first time it is read. */
export async function getShop(db: Tx | typeof prisma = prisma): Promise<Shop> {
  return db.shop.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
}
