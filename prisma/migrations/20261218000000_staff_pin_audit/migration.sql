-- Staff PINs, audit trail and "who sold it". Additive only.
ALTER TABLE "Order" ADD COLUMN "soldById" TEXT, ADD COLUMN "soldByName" TEXT;
ALTER TABLE "BoothClose" ADD COLUMN "staffName" TEXT;

CREATE TABLE "Staff" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Staff_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "action" TEXT NOT NULL,
    "staffId" TEXT,
    "staffName" TEXT,
    "orderId" TEXT,
    "boothId" TEXT,
    "label" TEXT,
    "amount" INTEGER,
    "reason" TEXT,
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AuditLog_at_idx" ON "AuditLog"("at");
CREATE INDEX "AuditLog_boothId_at_idx" ON "AuditLog"("boothId", "at");
