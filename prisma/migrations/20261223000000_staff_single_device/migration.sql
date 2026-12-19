-- One booth seller = one device at a time: the id of the sign-in that is currently valid for this person.
-- A sign-in made with a different id has been replaced by a newer login elsewhere. Additive: one nullable column.
ALTER TABLE "Staff" ADD COLUMN "sessionId" TEXT;
