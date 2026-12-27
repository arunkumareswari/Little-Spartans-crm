-- The renewed pack whose first class made room for this compensation class (CP-14); null for every other booking.
ALTER TABLE "compensation_bookings" ADD COLUMN "moved_enrolment_id" UUID;
ALTER TABLE "compensation_bookings" ADD CONSTRAINT "compensation_bookings_moved_enrolment_id_fkey" FOREIGN KEY ("moved_enrolment_id") REFERENCES "enrolments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
