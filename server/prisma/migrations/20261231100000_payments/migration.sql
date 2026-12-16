-- Payments received from parents. Never deleted: a wrong entry is voided with a reason.
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE');
CREATE TYPE "PaymentStatus" AS ENUM ('PAID', 'VOID');

CREATE TABLE "payments" (
  "id" UUID NOT NULL,
  "receipt_no" TEXT NOT NULL,
  "child_id" UUID NOT NULL,
  "program_id" UUID,
  "program_name" TEXT,
  "plan_id" UUID,
  "plan_name" TEXT,
  "offer_id" UUID,
  "offer_name" TEXT,
  "period_from" DATE NOT NULL,
  "period_to" DATE NOT NULL,
  "amount_inr" INTEGER NOT NULL,
  "discount_inr" INTEGER NOT NULL DEFAULT 0,
  "method" "PaymentMethod" NOT NULL,
  "reference" TEXT,
  "paid_on" DATE NOT NULL,
  "notes" TEXT,
  "status" "PaymentStatus" NOT NULL DEFAULT 'PAID',
  "void_reason" TEXT,
  "voided_at" TIMESTAMPTZ(6),
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payments_amount_check" CHECK ("amount_inr" > 0 AND "discount_inr" >= 0),
  CONSTRAINT "payments_period_check" CHECK ("period_to" >= "period_from")
);
CREATE UNIQUE INDEX "payments_receipt_no_key" ON "payments"("receipt_no");
CREATE INDEX "payments_child_id_paid_on_idx" ON "payments"("child_id", "paid_on");
CREATE INDEX "payments_paid_on_idx" ON "payments"("paid_on");
ALTER TABLE "payments" ADD CONSTRAINT "payments_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "membership_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

GRANT SELECT, INSERT, UPDATE ON "payments" TO ls_app;
