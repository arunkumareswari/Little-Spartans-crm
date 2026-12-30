-- Where the coach was at check-out, beside the check-in position already kept.
ALTER TABLE "coach_attendance" ADD COLUMN "check_out_lat" DECIMAL(9,6),
ADD COLUMN "check_out_lng" DECIMAL(9,6);
