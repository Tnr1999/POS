-- Booth offline mode: each booth seller carries a device number 1-9 that prefixes the slip numbers
-- they issue while offline (2-01, 2-02 ...). Unique, so two sellers can never issue the same slip.
-- Additive only: one nullable column, one unique index. Existing booth-capable people get 1..9 in order of joining.
ALTER TABLE "Staff" ADD COLUMN "deviceNo" INTEGER;
ALTER TABLE "Staff" ADD CONSTRAINT "Staff_deviceNo_range" CHECK ("deviceNo" IS NULL OR ("deviceNo" BETWEEN 1 AND 9));
CREATE UNIQUE INDEX "Staff_deviceNo_key" ON "Staff"("deviceNo");

UPDATE "Staff" s SET "deviceNo" = r.n
FROM (
  SELECT id, ROW_NUMBER() OVER (ORDER BY "createdAt", name) AS n
  FROM "Staff" WHERE active AND "area" IN ('ALL', 'EVENT')
) r
WHERE s.id = r.id AND r.n <= 9;
