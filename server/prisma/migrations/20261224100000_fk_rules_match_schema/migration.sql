-- Schema drift: 8 foreign keys were created by hand-written migrations (20261208100000_batch_ui_fields_waitlist,
-- 20261209100000_class_plan, 20261212100000_compensation_slots) without ON UPDATE CASCADE, and the compensation
-- ones with the default NO ACTION instead of RESTRICT. Re-create each exactly as schema.prisma expects.
-- ADD ... NOT VALID takes only a short lock (no scan of existing rows); VALIDATE CONSTRAINT then checks the rows
-- under a lock that still allows reads and writes. No behaviour change in practice: ids are uuids and never updated.
-- R2-02: no new grant for ls_app; referential actions run with the table owner's rights.

-- batch_waitlist.batch_id -> batches: ON DELETE CASCADE ON UPDATE CASCADE
ALTER TABLE "batch_waitlist" DROP CONSTRAINT "batch_waitlist_batch_id_fkey";
ALTER TABLE "batch_waitlist" ADD CONSTRAINT "batch_waitlist_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "batch_waitlist" VALIDATE CONSTRAINT "batch_waitlist_batch_id_fkey";

-- batch_waitlist.child_id -> children: ON DELETE CASCADE ON UPDATE CASCADE
ALTER TABLE "batch_waitlist" DROP CONSTRAINT "batch_waitlist_child_id_fkey";
ALTER TABLE "batch_waitlist" ADD CONSTRAINT "batch_waitlist_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "batch_waitlist" VALIDATE CONSTRAINT "batch_waitlist_child_id_fkey";

-- session_details.session_id -> sessions: ON DELETE CASCADE ON UPDATE CASCADE
ALTER TABLE "session_details" DROP CONSTRAINT "session_details_session_id_fkey";
ALTER TABLE "session_details" ADD CONSTRAINT "session_details_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "session_details" VALIDATE CONSTRAINT "session_details_session_id_fkey";

-- compensation_slots.center_id -> centers: ON DELETE RESTRICT ON UPDATE CASCADE
ALTER TABLE "compensation_slots" DROP CONSTRAINT "compensation_slots_center_id_fkey";
ALTER TABLE "compensation_slots" ADD CONSTRAINT "compensation_slots_center_id_fkey" FOREIGN KEY ("center_id") REFERENCES "centers"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "compensation_slots" VALIDATE CONSTRAINT "compensation_slots_center_id_fkey";

-- compensation_slots.program_id -> programs: ON DELETE RESTRICT ON UPDATE CASCADE
ALTER TABLE "compensation_slots" DROP CONSTRAINT "compensation_slots_program_id_fkey";
ALTER TABLE "compensation_slots" ADD CONSTRAINT "compensation_slots_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "compensation_slots" VALIDATE CONSTRAINT "compensation_slots_program_id_fkey";

-- compensation_slot_bookings.slot_id -> compensation_slots: ON DELETE RESTRICT ON UPDATE CASCADE
ALTER TABLE "compensation_slot_bookings" DROP CONSTRAINT "compensation_slot_bookings_slot_id_fkey";
ALTER TABLE "compensation_slot_bookings" ADD CONSTRAINT "compensation_slot_bookings_slot_id_fkey" FOREIGN KEY ("slot_id") REFERENCES "compensation_slots"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "compensation_slot_bookings" VALIDATE CONSTRAINT "compensation_slot_bookings_slot_id_fkey";

-- compensation_slot_bookings.credit_id -> compensation_credits: ON DELETE RESTRICT ON UPDATE CASCADE
ALTER TABLE "compensation_slot_bookings" DROP CONSTRAINT "compensation_slot_bookings_credit_id_fkey";
ALTER TABLE "compensation_slot_bookings" ADD CONSTRAINT "compensation_slot_bookings_credit_id_fkey" FOREIGN KEY ("credit_id") REFERENCES "compensation_credits"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "compensation_slot_bookings" VALIDATE CONSTRAINT "compensation_slot_bookings_credit_id_fkey";

-- compensation_slot_bookings.child_id -> children: ON DELETE RESTRICT ON UPDATE CASCADE
ALTER TABLE "compensation_slot_bookings" DROP CONSTRAINT "compensation_slot_bookings_child_id_fkey";
ALTER TABLE "compensation_slot_bookings" ADD CONSTRAINT "compensation_slot_bookings_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "compensation_slot_bookings" VALIDATE CONSTRAINT "compensation_slot_bookings_child_id_fkey";
