import "server-only";
import { randomUUID } from "node:crypto";
import { prisma, type Tx } from "./db";
import { DomainError } from "./errors";
import { newToken } from "./catalog";

/**
 * A table's QR belongs to one sitting (a TableSession): opened by staff, dead the moment the bill is paid or cancelled.
 * Rule that must always hold: an OPEN table bill has an open session, and a free table has none.
 *
 * Locks, always in this order (same as moving / merging tables): 1. the table's advisory lock, 2. read the session, 3. the order row FOR UPDATE.
 */
export const PRINT_WINDOW_MIN = 10; // a print request older than this is not printed by itself any more
export const CLAIM_LEASE_SEC = 30; // a claim nobody finished can be taken again after this

export async function lockTables(tx: Tx, ids: string[]) {
  for (const id of [...new Set(ids)].sort()) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"table-order:" + id}))`;
}

/** Close every open session of a table (inside the transaction that pays or cancels its bill). */
export async function closeSessionsTx(tx: Tx, tableId: string, reason: "PAID" | "CANCELLED" | "EMPTY") {
  await tx.tableSession.updateMany({ where: { tableId, closedAt: null }, data: { closedAt: new Date(), closeReason: reason } });
}

/** The open session of a table, made if there is none (a bill started by staff without opening the table first). The table lock must be held. */
export async function ensureSessionTx(tx: Tx, tableId: string, by?: string | null) {
  const open = await tx.tableSession.findFirst({ where: { tableId, closedAt: null }, orderBy: { openedAt: "desc" } });
  if (open) return open;
  return tx.tableSession.create({ data: { tableId, token: newToken(), openedByName: by ?? null } });
}

/** Open a table. One already open (another phone was first) is returned as it is. `print` asks the counter printer for a slip. */
export async function openTable(tableId: string, o: { print: boolean; by?: string | null }) {
  return prisma.$transaction(async (tx) => {
    await lockTables(tx, [tableId]);
    const table = await tx.table.findUnique({ where: { id: tableId }, select: { id: true } });
    if (!table) throw new DomainError("TABLE_NOT_FOUND", "ไม่พบโต๊ะนี้");
    const open = await tx.tableSession.findFirst({ where: { tableId, closedAt: null }, orderBy: { openedAt: "desc" } });
    if (open) {
      if (o.print) await tx.tableSession.update({ where: { id: open.id }, data: { askedAt: new Date(), claimedAt: null, claimId: null, printedAt: null } });
      return { sessionId: open.id, token: open.token, created: false };
    }
    const s = await tx.tableSession.create({ data: { tableId, token: newToken(), openedByName: o.by ?? null, askedAt: o.print ? new Date() : null } });
    return { sessionId: s.id, token: s.token, created: true };
  });
}

/** Close a table nobody ordered at (opened by mistake), or whose only bill has every line cancelled. A table with real lines is refused. */
export async function closeEmptyTable(tableId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    await lockTables(tx, [tableId]);
    const order = await tx.order.findFirst({ where: { tableId, status: "OPEN" }, select: { id: true } });
    if (order) {
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${order.id} FOR UPDATE`;
      const live = await tx.orderItem.count({ where: { orderId: order.id, status: { not: "CANCELLED" } } });
      if (live > 0) throw new DomainError("INVALID", "โต๊ะนี้มีรายการอยู่ คิดเงินหรือยกเลิกบิลก่อน");
      await tx.order.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
    }
    const r = await tx.tableSession.updateMany({ where: { tableId, closedAt: null }, data: { closedAt: new Date(), closeReason: "EMPTY" } });
    return r.count > 0 || !!order;
  });
}

/** A new QR: the old slip stops working at once, the bill stays. */
export async function rotateSession(sessionId: string, by?: string | null) {
  return prisma.$transaction(async (tx) => {
    const cur = await tx.tableSession.findUnique({ where: { id: sessionId }, select: { tableId: true } });
    if (!cur) throw new DomainError("SESSION_CLOSED", "โต๊ะนี้ปิดไปแล้ว");
    await lockTables(tx, [cur.tableId]);
    const s = await tx.tableSession.findUnique({ where: { id: sessionId } });
    if (!s || s.closedAt) throw new DomainError("SESSION_CLOSED", "โต๊ะนี้ปิดไปแล้ว");
    await tx.tableSession.update({ where: { id: s.id }, data: { closedAt: new Date(), closeReason: "ROTATED" } });
    const n = await tx.tableSession.create({ data: { tableId: s.tableId, token: newToken(), openedByName: by ?? s.openedByName, openedAt: s.openedAt, askedAt: new Date() } });
    return { sessionId: n.id, token: n.token };
  });
}

/** Print the same slip again (same token). */
export async function askPrint(sessionId: string): Promise<boolean> {
  const r = await prisma.tableSession.updateMany({ where: { id: sessionId, closedAt: null }, data: { askedAt: new Date(), claimedAt: null, claimId: null, printedAt: null } });
  return r.count === 1;
}

export type PrintJob = { sessionId: string; claimId: string; token: string; tableName: string; openedAt: string };

/**
 * The counter printer takes the oldest slip waiting: one UPDATE, so two screens asking at the same moment get different slips (or one gets none).
 * A slip that was claimed but never confirmed can be taken again after CLAIM_LEASE_SEC.
 */
export async function claimPrint(): Promise<{ job: PrintJob | null; stale: number }> {
  const claimId = randomUUID();
  const rows = await prisma.$queryRaw<{ id: string; token: string; tableId: string; openedAt: Date }[]>`
    UPDATE "TableSession" SET "claimedAt" = now() AT TIME ZONE 'UTC', "claimId" = ${claimId}, "updatedAt" = now() AT TIME ZONE 'UTC'
    WHERE id = (
      SELECT id FROM "TableSession"
      WHERE "closedAt" IS NULL AND "askedAt" IS NOT NULL AND "printedAt" IS NULL
        AND "askedAt" > (now() AT TIME ZONE 'UTC') - make_interval(mins => ${PRINT_WINDOW_MIN})
        AND ("claimedAt" IS NULL OR "claimedAt" < (now() AT TIME ZONE 'UTC') - make_interval(secs => ${CLAIM_LEASE_SEC}))
      ORDER BY "askedAt" ASC LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING id, token, "tableId", "openedAt"`;
  const stale = await staleCount();
  const r = rows[0];
  if (!r) return { job: null, stale };
  const t = await prisma.table.findUnique({ where: { id: r.tableId }, select: { name: true } });
  return { job: { sessionId: r.id, claimId, token: r.token, tableName: t?.name ?? "", openedAt: r.openedAt.toISOString() }, stale };
}

/** The whole slip reached the printer. (Not proof that paper came out.) */
export async function donePrint(sessionId: string, claimId: string): Promise<boolean> {
  const r = await prisma.tableSession.updateMany({ where: { id: sessionId, claimId, closedAt: null }, data: { printedAt: new Date() } });
  return r.count === 1;
}

/** Open tables whose slip was asked for more than PRINT_WINDOW_MIN ago and never printed. They wait for a person to press the button. */
export async function staleCount(): Promise<number> {
  const rows = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM "TableSession" WHERE "closedAt" IS NULL AND "askedAt" IS NOT NULL AND "printedAt" IS NULL
      AND "askedAt" <= (now() AT TIME ZONE 'UTC') - make_interval(mins => ${PRINT_WINDOW_MIN})`;
  return Number(rows[0]?.n ?? 0);
}

/** "พิมพ์ใบที่ค้าง": put the stale requests back in the queue. */
export async function requeueStale(): Promise<number> {
  const n = await prisma.$executeRaw`
    UPDATE "TableSession" SET "askedAt" = now() AT TIME ZONE 'UTC', "claimedAt" = NULL, "claimId" = NULL, "updatedAt" = now() AT TIME ZONE 'UTC'
    WHERE "closedAt" IS NULL AND "askedAt" IS NOT NULL AND "printedAt" IS NULL AND "askedAt" <= (now() AT TIME ZONE 'UTC') - make_interval(mins => ${PRINT_WINDOW_MIN})`;
  return n;
}

export async function tokenOf(sessionId: string): Promise<string | null> {
  const s = await prisma.tableSession.findFirst({ where: { id: sessionId, closedAt: null }, select: { token: true } });
  return s?.token ?? null;
}

/** What a scanned token is: open, closed (with why), or unknown. */
export async function findByToken(token: string) {
  const s = await prisma.tableSession.findUnique({ where: { token }, select: { id: true, tableId: true, closedAt: true, closeReason: true, openedAt: true, table: { select: { name: true } } } });
  if (!s) return null;
  return { id: s.id, tableId: s.tableId, tableName: s.table.name, open: s.closedAt === null, closeReason: s.closeReason, openedAt: s.openedAt };
}

/** Tables still open (for the closing page): which ones have dishes on a bill and which were opened and left empty. */
export async function openTablesNow() {
  const rows = await prisma.tableSession.findMany({
    where: { closedAt: null },
    orderBy: { openedAt: "asc" },
    select: { tableId: true, openedAt: true, table: { select: { name: true, orders: { where: { status: "OPEN" }, select: { items: { where: { status: { not: "CANCELLED" } }, select: { id: true }, take: 1 } } } } } },
  });
  return rows.map((r) => ({ id: r.tableId, name: r.table.name, openedAt: r.openedAt.toISOString(), hasItems: r.table.orders.some((o) => o.items.length > 0) }));
}
