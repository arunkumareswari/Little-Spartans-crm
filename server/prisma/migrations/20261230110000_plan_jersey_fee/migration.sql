-- The jersey price of a plan that does not include it. Empty = "extra fee", the amount is set at the sale.
ALTER TABLE "membership_plans" ADD COLUMN "jersey_fee_inr" INTEGER;
ALTER TABLE "membership_plans" ADD CONSTRAINT "membership_plans_jersey_fee_check" CHECK ("jersey_fee_inr" IS NULL OR "jersey_fee_inr" >= 0);
