-- F-09: foreign-key index for demo_bookings.lead_id. EXPLAIN (ANALYZE) on 37,500 demos / 15,000 leads:
-- listByLead (WHERE lead_id = ? ORDER BY created_at DESC) and the demo list filtered by lead went from a
-- Seq Scan (~2.1 ms) to a Bitmap Index Scan on this index (~0.02 ms). The partial unique index
-- demo_bookings_one_live_per_lead covers only status = 'BOOKED', so it cannot serve these queries.
-- Not CONCURRENTLY: the table is small (one row per demo) and the build takes milliseconds.
-- The other F-09 candidates were measured and left out (no query uses them):
--   compensation_slot_bookings.slot_id: every query filters released_at IS NULL and already uses the
--     partial unique index compensation_slot_bookings_live_child (slot_id, child_id);
--   compensation_bookings.credit_id, child_achievements.batch_id, holidays.center_id / batch_id: no query
--     filters on them, and their parents are never deleted (ls_app has no DELETE there), so no FK check uses them.

-- CreateIndex
CREATE INDEX "demo_bookings_lead_id_idx" ON "demo_bookings"("lead_id");
