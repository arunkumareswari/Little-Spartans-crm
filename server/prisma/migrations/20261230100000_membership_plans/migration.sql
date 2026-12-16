-- Membership plans (the rate card): one price for every program, the plan decides the duration.
-- The Admin edits them in place; the audit log keeps every earlier value.
CREATE TABLE "membership_plans" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "price_inr" INTEGER NOT NULL,
  "duration_months" INTEGER NOT NULL,
  "registration_fee_inr" INTEGER NOT NULL,
  "report_card_fee_inr" INTEGER NOT NULL DEFAULT 0,
  "break_fee_inr" INTEGER,
  "jersey_included" BOOLEAN NOT NULL DEFAULT false,
  "batch_certificate" BOOLEAN NOT NULL DEFAULT false,
  "events_discount_pct" INTEGER NOT NULL DEFAULT 0,
  "free_class_freeze" BOOLEAN NOT NULL DEFAULT false,
  "payment_window_months" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
  "window_enforced" BOOLEAN NOT NULL DEFAULT false,
  "offer_label" TEXT,
  "offer_discount_pct" INTEGER,
  "offer_starts_on" DATE,
  "offer_ends_on" DATE,
  "notes" TEXT,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  "created_by" UUID,
  CONSTRAINT "membership_plans_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "membership_plans_price_check" CHECK ("price_inr" >= 0 AND "registration_fee_inr" >= 0 AND "report_card_fee_inr" >= 0 AND ("break_fee_inr" IS NULL OR "break_fee_inr" >= 0)),
  CONSTRAINT "membership_plans_duration_check" CHECK ("duration_months" BETWEEN 1 AND 36),
  CONSTRAINT "membership_plans_pct_check" CHECK ("events_discount_pct" BETWEEN 0 AND 100 AND ("offer_discount_pct" IS NULL OR "offer_discount_pct" BETWEEN 0 AND 100))
);
CREATE UNIQUE INDEX "membership_plans_name_key" ON "membership_plans"("name");
GRANT SELECT, INSERT, UPDATE ON "membership_plans" TO ls_app;
