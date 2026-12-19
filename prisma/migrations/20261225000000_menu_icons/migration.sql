-- Owner-chosen icons for categories and dishes (keys from src/lib/menuIcons.ts). Additive: two nullable columns, nothing to backfill.
ALTER TABLE "Category" ADD COLUMN "icon" TEXT;
ALTER TABLE "MenuItem" ADD COLUMN "icon" TEXT;
