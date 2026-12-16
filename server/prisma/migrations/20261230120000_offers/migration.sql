-- Offers become their own thing: a festival discount points at plans and never changes the plan price.
-- (The offer fields that sat on the plan are dropped; no offer had been saved yet.)
ALTER TABLE "membership_plans" DROP CONSTRAINT "membership_plans_pct_check";
ALTER TABLE "membership_plans" ADD CONSTRAINT "membership_plans_pct_check" CHECK ("events_discount_pct" BETWEEN 0 AND 100);
ALTER TABLE "membership_plans"
  DROP COLUMN "offer_label",
  DROP COLUMN "offer_discount_pct",
  DROP COLUMN "offer_starts_on",
  DROP COLUMN "offer_ends_on";

CREATE TYPE "OfferDiscountType" AS ENUM ('PERCENT', 'FLAT');

CREATE TABLE "offers" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "discount_type" "OfferDiscountType" NOT NULL,
  "discount_value" INTEGER NOT NULL,
  "starts_on" DATE NOT NULL,
  "ends_on" DATE,
  "all_plans" BOOLEAN NOT NULL DEFAULT false,
  "promo_code" TEXT,
  "max_redemptions" INTEGER,
  "notes" TEXT,
  "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  "created_by" UUID,
  CONSTRAINT "offers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "offers_value_check" CHECK ("discount_value" > 0 AND ("discount_type" <> 'PERCENT' OR "discount_value" <= 100)),
  CONSTRAINT "offers_dates_check" CHECK ("ends_on" IS NULL OR "ends_on" >= "starts_on"),
  CONSTRAINT "offers_max_check" CHECK ("max_redemptions" IS NULL OR "max_redemptions" > 0)
);
CREATE UNIQUE INDEX "offers_name_key" ON "offers"("name");
CREATE UNIQUE INDEX "offers_promo_code_key" ON "offers"("promo_code");

CREATE TABLE "offer_plans" (
  "offer_id" UUID NOT NULL,
  "plan_id" UUID NOT NULL,
  CONSTRAINT "offer_plans_pkey" PRIMARY KEY ("offer_id", "plan_id")
);
ALTER TABLE "offer_plans" ADD CONSTRAINT "offer_plans_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "offer_plans" ADD CONSTRAINT "offer_plans_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "membership_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

GRANT SELECT, INSERT, UPDATE ON "offers" TO ls_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "offer_plans" TO ls_app;
