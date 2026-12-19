-- Staff sign in with a user name + their 6-digit PIN (PINs no longer have to be unique across people).
-- Additive: one column. Existing people are backfilled as staff1, staff2 ... in order of joining; the owner can rename them in Settings.
ALTER TABLE "Staff" ADD COLUMN "username" TEXT;
UPDATE "Staff" s SET "username" = 'staff' || r.n
FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY "createdAt", name, id) AS n FROM "Staff") r
WHERE s.id = r.id;
ALTER TABLE "Staff" ALTER COLUMN "username" SET NOT NULL;
ALTER TABLE "Staff" ADD CONSTRAINT "Staff_username_lower" CHECK ("username" = lower("username"));
CREATE UNIQUE INDEX "Staff_username_key" ON "Staff"("username");
