-- Additive only: nothing existing is changed or removed.

-- AlterTable
ALTER TABLE "MenuItem" ADD COLUMN     "options" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "BoothClose" (
    "id" TEXT NOT NULL,
    "boothId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "float" INTEGER NOT NULL,
    "cashSales" INTEGER NOT NULL,
    "expected" INTEGER NOT NULL,
    "counted" INTEGER NOT NULL,
    "diff" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoothClose_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BoothClose_boothId_day_idx" ON "BoothClose"("boothId", "day");

-- AddForeignKey
ALTER TABLE "BoothClose" ADD CONSTRAINT "BoothClose_boothId_fkey" FOREIGN KEY ("boothId") REFERENCES "Booth"("id") ON DELETE CASCADE ON UPDATE CASCADE;
