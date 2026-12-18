-- Additive only: nothing existing is changed or removed.

-- CreateTable
CREATE TABLE "ShopClose" (
    "id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "float" INTEGER NOT NULL,
    "cashSales" INTEGER NOT NULL,
    "expected" INTEGER NOT NULL,
    "counted" INTEGER NOT NULL,
    "diff" INTEGER NOT NULL,
    "note" TEXT,
    "staffName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopClose_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "method" "PayMethod" NOT NULL,
    "amount" INTEGER NOT NULL,
    "received" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShopClose_day_idx" ON "ShopClose"("day");

-- CreateIndex
CREATE INDEX "Payment_orderId_idx" ON "Payment"("orderId");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: every bill already paid becomes ONE payment, so reports can read money by method from Payment alone.
INSERT INTO "Payment" ("id", "orderId", "method", "amount", "received", "createdAt")
SELECT 'bf_' || o."id", o."id", o."payMethod", o."total", COALESCE(o."received", o."total"), COALESCE(o."paidAt", o."createdAt")
FROM "Order" o
WHERE o."status" = 'PAID' AND o."payMethod" IS NOT NULL AND o."total" IS NOT NULL;
