-- A person's PIN is now their login: what they may open is set per person. Additive only.
ALTER TABLE "Staff" ADD COLUMN "role" TEXT NOT NULL DEFAULT 'STAFF', ADD COLUMN "area" TEXT NOT NULL DEFAULT 'ALL';
