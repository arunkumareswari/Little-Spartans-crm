-- D-03b: a re-demo reuses the same booking (the code never changes) and counts: redemo_count.

ALTER TABLE "demo_bookings" ADD COLUMN "redemo_count" INTEGER NOT NULL DEFAULT 0;

-- Fold earlier re-demo rows (DEMO-0001-R1 ...) back into the booking they came from: the parent takes the slot,
-- status and coach of the newest row and counts every re-demo.
DO $$
DECLARE c RECORD;
BEGIN
  LOOP
    SELECT * INTO c FROM demo_bookings WHERE rebook_of_id IS NOT NULL ORDER BY created_at, id LIMIT 1;
    EXIT WHEN NOT FOUND;
    UPDATE demo_bookings SET rebook_of_id = c.rebook_of_id WHERE rebook_of_id = c.id;
    DELETE FROM demo_bookings WHERE id = c.id;
    UPDATE demo_bookings SET
      status = c.status, center_id = c.center_id, program_id = c.program_id, demo_date = c.demo_date, start_time = c.start_time,
      session_id = c.session_id, coach_id = c.coach_id, cancel_reason = c.cancel_reason, marked_by = c.marked_by, marked_at = c.marked_at,
      reschedule_count = c.reschedule_count, redemo_count = redemo_count + 1
    WHERE id = c.rebook_of_id;
  END LOOP;
END $$;

ALTER TABLE "demo_bookings" DROP COLUMN "rebook_of_id";
