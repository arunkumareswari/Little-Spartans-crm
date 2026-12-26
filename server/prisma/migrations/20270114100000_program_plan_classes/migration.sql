-- The number of classes in a pack comes from the program (classes per week) and the plan (paid + free weeks).
ALTER TABLE "programs" ADD COLUMN "sessions_per_week" INTEGER NOT NULL DEFAULT 2;
ALTER TABLE "programs" ADD COLUMN "plan_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];

ALTER TABLE "membership_plans" ADD COLUMN "paid_weeks" INTEGER NOT NULL DEFAULT 4;
ALTER TABLE "membership_plans" ADD COLUMN "extra_weeks" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "membership_plans" ADD COLUMN "compensation_allowed" BOOLEAN NOT NULL DEFAULT true;

-- The rate card: Monthly 4 weeks, Quarterly 12 + 1, Half-Yearly 24 + 4, Annual 36 + 4. The Admin can edit these.
UPDATE "membership_plans" SET "paid_weeks" = "duration_months" * 4;
UPDATE "membership_plans" SET "compensation_allowed" = false WHERE "duration_months" = 1;
UPDATE "membership_plans" SET "extra_weeks" = 1 WHERE "duration_months" = 3;
UPDATE "membership_plans" SET "paid_weeks" = 24, "extra_weeks" = 4 WHERE "duration_months" = 7;
UPDATE "membership_plans" SET "paid_weeks" = 36, "extra_weeks" = 4 WHERE "duration_months" = 10;

-- Earlier enrolments have no plan: they keep their class count.
ALTER TABLE "enrolments" ADD COLUMN "plan_id" UUID;
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "membership_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "enrolments_plan_id_idx" ON "enrolments"("plan_id");
