-- D-03: a reschedule moves the same booking (the code never changes). A re-demo is a new booking coded <root>-R<n>.

ALTER TABLE "demo_bookings" ADD COLUMN "reschedule_count" INTEGER NOT NULL DEFAULT 0;

-- Earlier versions kept a RESCHEDULED row and created a new booking with a new code. Fold each chain back into one
-- booking: the newest row takes over the first code and counts every move.
DO $$
DECLARE r RECORD; s RECORD;
BEGIN
  LOOP
    SELECT * INTO r FROM demo_bookings WHERE status = 'RESCHEDULED' ORDER BY created_at, id LIMIT 1;
    EXIT WHEN NOT FOUND;
    SELECT * INTO s FROM demo_bookings WHERE rebook_of_id = r.id LIMIT 1;
    IF FOUND THEN
      UPDATE demo_bookings SET rebook_of_id = NULL WHERE id = s.id;
      DELETE FROM demo_bookings WHERE id = r.id;
      UPDATE demo_bookings SET code = r.code, reschedule_count = r.reschedule_count + 1, rebook_of_id = r.rebook_of_id WHERE id = s.id;
    ELSE
      UPDATE demo_bookings SET status = 'CANCELLED', cancel_reason = COALESCE(cancel_reason, 'Rescheduled (no later booking)') WHERE id = r.id;
    END IF;
  END LOOP;
END $$;
