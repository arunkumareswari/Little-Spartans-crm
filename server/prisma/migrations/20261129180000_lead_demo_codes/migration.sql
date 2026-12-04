-- Human codes for the admin UI: ENQ-0001 (leads) and DEMO-0001 (demo bookings).

ALTER TABLE "leads" ADD COLUMN "code" TEXT;
ALTER TABLE "demo_bookings" ADD COLUMN "code" TEXT;

-- Rows created before this migration (none on a fresh install) get codes in creation order.
UPDATE "leads" l SET "code" = 'ENQ-' || LPAD(r.n::text, 4, '0')
  FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, id) AS n FROM "leads") r WHERE l.id = r.id;
UPDATE "demo_bookings" d SET "code" = 'DEMO-' || LPAD(r.n::text, 4, '0')
  FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, id) AS n FROM "demo_bookings") r WHERE d.id = r.id;

INSERT INTO "id_sequences" ("name", "value") SELECT 'lead', COUNT(*) FROM "leads" HAVING COUNT(*) > 0
  ON CONFLICT ("name") DO UPDATE SET "value" = EXCLUDED."value";
INSERT INTO "id_sequences" ("name", "value") SELECT 'demo', COUNT(*) FROM "demo_bookings" HAVING COUNT(*) > 0
  ON CONFLICT ("name") DO UPDATE SET "value" = EXCLUDED."value";

ALTER TABLE "leads" ALTER COLUMN "code" SET NOT NULL;
ALTER TABLE "demo_bookings" ALTER COLUMN "code" SET NOT NULL;

CREATE UNIQUE INDEX "leads_code_key" ON "leads"("code");
CREATE UNIQUE INDEX "demo_bookings_code_key" ON "demo_bookings"("code");
