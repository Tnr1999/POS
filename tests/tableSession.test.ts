import { beforeEach, describe, expect, it } from "vitest";
import { db, openToken, reset, seedMenu } from "./helpers";

beforeEach(reset);

const T = async () => ({ ts: await import("@/server/tableSession"), orders: await import("@/server/orders"), live: await import("@/server/live"), prisma: await db() });

describe("table sessions: one QR per sitting", () => {
  it("opening twice (two phones) gives one QR; after payment a new sitting gets a new one, and the old one sees nothing of it", async () => {
    const { ts, orders, live } = await T();
    const { rice, table } = await seedMenu();
    const a = await ts.openTable(table.id, { print: false });
    const b = await ts.openTable(table.id, { print: true });
    expect(b.token).toBe(a.token); expect(b.created).toBe(false);
    const first = await orders.placeOrder({ sessionId: a.sessionId, lines: [{ menuItemId: rice.id, qty: 1 }], source: "CUSTOMER", submissionId: "c-1111111" });
    await orders.payOrder(first.orderId, { method: "CASH", received: 6000 });
    expect(await live.customerData(a.token)).toMatchObject({ closed: true, order: null, reason: "PAID" });
    const next = await ts.openTable(table.id, { print: false });
    expect(next.token).not.toBe(a.token);
    await orders.placeOrder({ sessionId: next.sessionId, lines: [{ menuItemId: rice.id, qty: 2 }], source: "CUSTOMER", submissionId: "c-2222222" });
    const old = await live.customerData(a.token); // the old slip: still nothing, never the new party's bill
    expect(old).toMatchObject({ closed: true, order: null });
    expect((await live.customerData(next.token))?.order?.items).toHaveLength(1);
  });

  it("a customer cannot order on a closed sitting; a repeat of an order that did get through still answers yes", async () => {
    const { ts, orders } = await T();
    const { rice, table } = await seedMenu();
    const s = await ts.openTable(table.id, { print: false });
    const input = { sessionId: s.sessionId, lines: [{ menuItemId: rice.id, qty: 1 }], source: "CUSTOMER" as const, submissionId: "dup-1111111" };
    const first = await orders.placeOrder(input);
    await orders.payOrder(first.orderId, { method: "CASH", received: 6000 });
    const again = await orders.placeOrder(input); // same press, sent again after the table closed (the answer got lost)
    expect(again).toMatchObject({ orderId: first.orderId, duplicate: true });
    await expect(orders.placeOrder({ ...input, submissionId: "new-2222222" })).rejects.toMatchObject({ code: "SESSION_CLOSED" });
    await expect(orders.placeOrder({ ...input, sessionId: "nope", submissionId: "new-3333333" })).rejects.toMatchObject({ code: "SESSION_CLOSED" });
  });

  it("ordering and paying at the same moment: an order is either on the bill that was paid or refused, never a stray new bill", async () => {
    const { ts, orders, prisma } = await T();
    const { rice, table } = await seedMenu();
    for (let round = 0; round < 12; round++) {
      const s = await ts.openTable(table.id, { print: false });
      const base = await orders.placeOrder({ sessionId: s.sessionId, lines: [{ menuItemId: rice.id, qty: 1 }], source: "CUSTOMER", submissionId: `base-${round}-xxxxxx` });
      const late = Array.from({ length: 4 }, (_, i) => orders.placeOrder({ sessionId: s.sessionId, lines: [{ menuItemId: rice.id, qty: 1 }], source: "CUSTOMER", submissionId: `late-${round}-${i}-xxxxx` }).then((r) => r, (e) => e));
      const pay = orders.payOrder(base.orderId, { method: "CASH", received: 100_000 });
      const [paid, ...results] = await Promise.all([pay, ...late]);
      expect(paid.alreadyPaid).toBe(false);
      expect(await prisma.order.count({ where: { tableId: table.id, status: "OPEN" } })).toBe(0); // no stray new bill
      for (const r of results) if (r instanceof Error) expect(r).toMatchObject({ code: "SESSION_CLOSED" });
      const onBill = await prisma.orderItem.count({ where: { orderId: base.orderId } });
      expect(onBill).toBe(1 + results.filter((r) => !(r instanceof Error)).length); // every order that was accepted is on the paid bill
      expect(await prisma.tableSession.count({ where: { tableId: table.id, closedAt: null } })).toBe(0);
    }
  });

  it("staff ordering at a table nobody opened opens it (no slip); paying closes it; refunding does not reopen it", async () => {
    const { orders, prisma } = await T();
    const { rice, table } = await seedMenu();
    const { orderId } = await orders.placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    const s = await prisma.tableSession.findFirstOrThrow({ where: { tableId: table.id } });
    expect(s.closedAt).toBeNull(); expect(s.askedAt).toBeNull();
    await orders.payOrder(orderId, { method: "CASH", received: 6000 });
    expect((await prisma.tableSession.findUniqueOrThrow({ where: { id: s.id } }))).toMatchObject({ closeReason: "PAID" });
    await orders.refundShopOrder({ orderId, reason: "ทดสอบ" });
    expect(await prisma.tableSession.count({ where: { tableId: table.id, closedAt: null } })).toBe(0);
  });

  it("cancelling the whole bill closes the sitting", async () => {
    const { orders, prisma } = await T();
    const { rice, table } = await seedMenu();
    const { orderId } = await orders.placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    expect(await orders.cancelOrder(orderId)).toBe(true);
    expect(await prisma.tableSession.findFirstOrThrow({ where: { tableId: table.id } })).toMatchObject({ closeReason: "CANCELLED" });
  });

  it("closing a table: refused with dishes on the bill; fine when nothing was ordered or every dish was cancelled", async () => {
    const { ts, orders, prisma } = await T();
    const { rice, table } = await seedMenu();
    await ts.openTable(table.id, { print: false });
    expect(await ts.closeEmptyTable(table.id)).toBe(true); // opened by mistake
    expect(await prisma.tableSession.count({ where: { closedAt: null } })).toBe(0);
    const { orderId } = await orders.placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    await expect(ts.closeEmptyTable(table.id)).rejects.toMatchObject({ code: "INVALID" });
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId } });
    await orders.cancelItem(item.id);
    expect(await ts.closeEmptyTable(table.id)).toBe(true); // every line cancelled: the empty bill goes with it
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("CANCELLED");
    expect(await prisma.tableSession.count({ where: { closedAt: null } })).toBe(0);
  });

  it("a new QR: the old slip dies, the bill stays whole", async () => {
    const { ts, orders, live, prisma } = await T();
    const { rice, table } = await seedMenu();
    const s = await ts.openTable(table.id, { print: false });
    await orders.placeOrder({ sessionId: s.sessionId, lines: [{ menuItemId: rice.id, qty: 2 }], source: "CUSTOMER", submissionId: "rot-1111111" });
    const n = await ts.rotateSession(s.sessionId);
    expect(n.token).not.toBe(s.token);
    expect(await live.customerData(s.token)).toMatchObject({ closed: true, reason: "ROTATED", order: null });
    expect((await live.customerData(n.token))?.order?.items).toHaveLength(1);
    await expect(orders.placeOrder({ sessionId: s.sessionId, lines: [{ menuItemId: rice.id, qty: 1 }], source: "CUSTOMER", submissionId: "rot-2222222" })).rejects.toMatchObject({ code: "SESSION_CLOSED" });
    await orders.placeOrder({ sessionId: n.sessionId, lines: [{ menuItemId: rice.id, qty: 1 }], source: "CUSTOMER", submissionId: "rot-3333333" });
    expect(await prisma.order.count({ where: { tableId: table.id, status: "OPEN" } })).toBe(1); // still one bill
    await expect(ts.rotateSession(s.sessionId)).rejects.toMatchObject({ code: "SESSION_CLOSED" });
  });

  it("the floor data shows each table's sitting but never a token; opening a table moves the version", async () => {
    const { ts, live } = await T();
    const { table } = await seedMenu();
    const v1 = await live.liveVersion();
    await ts.openTable(table.id, { print: true });
    expect(await live.liveVersion()).not.toBe(v1);
    const board = await live.boardData();
    const t = board.tables.find((x) => x.id === table.id)!;
    expect(t.session).toMatchObject({ askedAt: expect.any(String), printedAt: null });
    expect(JSON.stringify(board)).not.toMatch(/token/i);
  });

  it("an unknown token is not found; the old permanent table QR is dead", async () => {
    const { live } = await T();
    await seedMenu();
    expect(await live.customerData("nope")).toBeNull();
    expect(await live.customerVersion("tok-table-1")).toBeNull();
  });
});

describe("the counter printer queue", () => {
  it("two screens asking at once: one slip, printed once; a claim nobody finished can be taken again after 30 s", async () => {
    const { ts, prisma } = await T();
    const { table } = await seedMenu();
    const s = await ts.openTable(table.id, { print: true });
    const [a, b] = await Promise.all([ts.claimPrint(), ts.claimPrint()]);
    const jobs = [a.job, b.job].filter(Boolean);
    expect(jobs).toHaveLength(1);
    const claim = jobs[0]!;
    expect(claim).toMatchObject({ sessionId: s.sessionId, tableName: "โต๊ะ 1" });
    expect((await ts.claimPrint()).job).toBeNull(); // taken: nothing for the other screen
    await prisma.$executeRaw`UPDATE "TableSession" SET "claimedAt" = now() AT TIME ZONE 'UTC' - interval '31 seconds'`;
    const again = (await ts.claimPrint()).job;
    expect(again?.sessionId).toBe(s.sessionId); // the first screen lost the printer: someone else prints it
    expect(await ts.donePrint(s.sessionId, claim.claimId)).toBe(false); // the old claim can no longer confirm
    expect(await ts.donePrint(s.sessionId, again!.claimId)).toBe(true);
    expect((await ts.claimPrint()).job).toBeNull();
  });

  it("no print asked = nothing to claim; a closed table prints nothing; print again asks again", async () => {
    const { ts, orders, prisma } = await T();
    const { rice, table } = await seedMenu();
    const s = await ts.openTable(table.id, { print: false });
    expect((await ts.claimPrint()).job).toBeNull();
    expect(await ts.askPrint(s.sessionId)).toBe(true);
    const j = (await ts.claimPrint()).job!;
    await ts.donePrint(s.sessionId, j.claimId);
    expect((await ts.claimPrint()).job).toBeNull();
    await ts.askPrint(s.sessionId);
    expect((await ts.claimPrint()).job).not.toBeNull(); // same QR again
    await ts.askPrint(s.sessionId);
    const { orderId } = await orders.placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    await orders.payOrder(orderId, { method: "CASH", received: 6000 });
    expect((await ts.claimPrint()).job).toBeNull(); // the table closed first
    expect(await ts.askPrint(s.sessionId)).toBe(false);
    expect(await prisma.tableSession.count({ where: { closedAt: null } })).toBe(0);
  });

  it("a request older than 10 minutes is not printed by itself; the button puts it back", async () => {
    const { ts, prisma } = await T();
    const { table } = await seedMenu();
    await ts.openTable(table.id, { print: true });
    await prisma.$executeRaw`UPDATE "TableSession" SET "askedAt" = now() AT TIME ZONE 'UTC' - interval '11 minutes'`;
    expect(await ts.claimPrint()).toMatchObject({ job: null, stale: 1 });
    expect(await ts.requeueStale()).toBe(1);
    expect((await ts.claimPrint()).job).not.toBeNull();
  });
});

describe("what the staff phone and the closing page see", () => {
  it("open tables for the closing page: with dishes or empty", async () => {
    const { ts, orders } = await T();
    const { rice, table } = await seedMenu();
    expect(await ts.openTablesNow()).toEqual([]);
    await ts.openTable(table.id, { print: false });
    expect(await ts.openTablesNow()).toMatchObject([{ name: "โต๊ะ 1", hasItems: false }]);
    await orders.placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    expect(await ts.openTablesNow()).toMatchObject([{ hasItems: true }]);
    expect(await openToken(table.id)).toBeTruthy();
  });

  it("deleting a table that is open is refused", async () => {
    const { ts } = await T();
    const { table } = await seedMenu();
    const { deleteTable } = await import("@/server/catalog");
    await ts.openTable(table.id, { print: false });
    await expect(deleteTable(table.id)).rejects.toMatchObject({ code: "INVALID" });
    await ts.closeEmptyTable(table.id);
    await deleteTable(table.id);
  });
});
