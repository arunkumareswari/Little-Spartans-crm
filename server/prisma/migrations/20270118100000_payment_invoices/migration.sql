-- Two companies bill the fees: VADR for KK Nagar, Active Kids for every other location. Each counts its own invoice
-- numbers, starting again every month ("001/1226"). The registration fee inside a payment gets its own invoice line.
CREATE TYPE "BillingCompany" AS ENUM ('VADR', 'ACTIVE_KIDS');
ALTER TABLE "payments"
  ADD COLUMN "company" "BillingCompany",
  ADD COLUMN "invoice_no" TEXT,
  ADD COLUMN "center_name" TEXT,
  ADD COLUMN "registration_fee_inr" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "payments" ADD CONSTRAINT "payments_registration_check"
  CHECK ("registration_fee_inr" >= 0 AND "registration_fee_inr" <= "amount_inr" + "discount_inr");

-- Payments recorded before: the company of the kid's batch, numbered in the order they were paid. A kid who never had
-- a batch has no location, so that payment stays without an invoice.
UPDATE "payments" p SET "center_name" = (
  SELECT c."name"
  FROM "enrolments" e JOIN "batches" b ON b."id" = e."batch_id" JOIN "centers" c ON c."id" = b."center_id"
  WHERE e."child_id" = p."child_id"
  ORDER BY (e."status" <> 'WITHDRAWN') DESC, (e."program_id" IS NOT DISTINCT FROM p."program_id") DESC,
    (e."start_date" < p."period_to" + INTERVAL '1 month') DESC, e."start_date" DESC, e."id" DESC
  LIMIT 1
);
UPDATE "payments" SET "company" = (CASE WHEN regexp_replace(lower("center_name"), '[^a-z]', '', 'g') LIKE '%kknagar%' THEN 'VADR' ELSE 'ACTIVE_KIDS' END)::"BillingCompany"
WHERE "center_name" IS NOT NULL;
UPDATE "payments" p SET "invoice_no" = lpad(n."seq"::text, greatest(3, length(n."seq"::text)), '0') || '/' || to_char(p."paid_on", 'MMYY')
FROM (
  SELECT "id", row_number() OVER (PARTITION BY "company", date_trunc('month', "paid_on") ORDER BY "paid_on", "created_at", "id") AS "seq"
  FROM "payments" WHERE "company" IS NOT NULL
) n WHERE n."id" = p."id";
INSERT INTO "id_sequences" ("name", "value")
SELECT 'invoice:' || "company" || ':' || to_char("paid_on", 'MMYY'), count(*) FROM "payments" WHERE "company" IS NOT NULL
GROUP BY "company", to_char("paid_on", 'MMYY');

CREATE UNIQUE INDEX "payments_company_invoice_no_key" ON "payments"("company", "invoice_no");
