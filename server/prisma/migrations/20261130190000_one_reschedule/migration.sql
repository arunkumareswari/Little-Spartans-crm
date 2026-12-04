-- A re-demo is just another reschedule (the parent could not come and picked another date): one counter.
UPDATE "demo_bookings" SET "reschedule_count" = "reschedule_count" + "redemo_count";
ALTER TABLE "demo_bookings" DROP COLUMN "redemo_count";
