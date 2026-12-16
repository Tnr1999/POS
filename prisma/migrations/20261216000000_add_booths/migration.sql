-- AlterTable
ALTER TABLE "MenuItem" ADD COLUMN     "boothId" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "boothId" TEXT,
ADD COLUMN     "queueDay" TEXT,
ADD COLUMN     "queueNo" INTEGER;

-- CreateTable
CREATE TABLE "Booth" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "prefix" TEXT NOT NULL DEFAULT '',
    "sort" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Booth_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MenuItem_boothId_idx" ON "MenuItem"("boothId");

-- CreateIndex
CREATE INDEX "Order_boothId_status_paidAt_idx" ON "Order"("boothId", "status", "paidAt");

-- CreateIndex
CREATE UNIQUE INDEX "Order_boothId_queueDay_queueNo_key" ON "Order"("boothId", "queueDay", "queueNo");

-- AddForeignKey
ALTER TABLE "MenuItem" ADD CONSTRAINT "MenuItem_boothId_fkey" FOREIGN KEY ("boothId") REFERENCES "Booth"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_boothId_fkey" FOREIGN KEY ("boothId") REFERENCES "Booth"("id") ON DELETE SET NULL ON UPDATE CASCADE;

