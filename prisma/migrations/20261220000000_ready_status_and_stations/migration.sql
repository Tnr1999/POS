-- "Ready to serve" step between cooking and served, and which station (food kitchen / drinks bar) makes a dish.
-- Additive only: nothing is dropped, renamed or rewritten, and existing rows keep working as they are.

-- 1) New item status, ordered PENDING -> PREPARING -> READY -> SERVED. Existing rows are untouched.
ALTER TYPE "ItemStatus" ADD VALUE IF NOT EXISTS 'READY' AFTER 'PREPARING';

-- 2) Stations.
CREATE TYPE "Station" AS ENUM ('KITCHEN', 'BAR');

-- Category default is KITCHEN, so every existing category behaves exactly as before.
ALTER TABLE "Category" ADD COLUMN "station" "Station" NOT NULL DEFAULT 'KITCHEN';
-- Per-item override; NULL means "follow the category".
ALTER TABLE "MenuItem" ADD COLUMN "station" "Station";

-- 3) Sensible starting point: a category literally named "เครื่องดื่ม" (drinks) goes to the bar.
--    Only touches the new column of those rows; owners can change it from the menu page.
UPDATE "Category" SET "station" = 'BAR' WHERE "name" = 'เครื่องดื่ม';
