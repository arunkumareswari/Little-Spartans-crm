-- The area name of where a coach checked in and out, beside the coordinates.
ALTER TABLE "coach_attendance" ADD COLUMN "check_in_place" TEXT, ADD COLUMN "check_out_place" TEXT;
