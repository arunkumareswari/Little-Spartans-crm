-- Lead conversion (L-12) and the coach of a demo.

ALTER TABLE "enrolments" ADD COLUMN "lead_id" UUID;
CREATE UNIQUE INDEX "enrolments_lead_id_key" ON "enrolments"("lead_id");
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "demo_bookings" ADD COLUMN "coach_id" UUID;
ALTER TABLE "demo_bookings" ADD CONSTRAINT "demo_bookings_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "demo_bookings_coach_id_demo_date_idx" ON "demo_bookings"("coach_id", "demo_date");
