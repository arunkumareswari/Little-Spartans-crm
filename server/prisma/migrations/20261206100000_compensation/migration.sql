-- Compensation credits and make-up bookings (COMP-01.., BR-15..20).
CREATE TYPE "CompCreditStatus" AS ENUM ('AVAILABLE', 'USED', 'EXPIRED', 'VOID');
CREATE TYPE "CompBookingStatus" AS ENUM ('CONFIRMED', 'CANCELLED', 'ATTENDED', 'MISSED');

CREATE TABLE "compensation_credits" (
  "id" UUID NOT NULL,
  "child_id" UUID NOT NULL,
  "enrolment_id" UUID NOT NULL,
  "source_attendance_id" UUID NOT NULL,
  "status" "CompCreditStatus" NOT NULL DEFAULT 'AVAILABLE',
  "expires_on" DATE NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "compensation_credits_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "compensation_credits_source_attendance_id_key" ON "compensation_credits"("source_attendance_id");
CREATE INDEX "compensation_credits_child_id_status_idx" ON "compensation_credits"("child_id", "status");
ALTER TABLE "compensation_credits" ADD CONSTRAINT "compensation_credits_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "compensation_credits" ADD CONSTRAINT "compensation_credits_source_attendance_id_fkey" FOREIGN KEY ("source_attendance_id") REFERENCES "attendance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "compensation_bookings" (
  "id" UUID NOT NULL,
  "credit_id" UUID NOT NULL,
  "child_id" UUID NOT NULL,
  "target_session_id" UUID NOT NULL,
  "status" "CompBookingStatus" NOT NULL DEFAULT 'CONFIRMED',
  "cancel_reason" TEXT,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "compensation_bookings_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "compensation_bookings_target_session_id_status_idx" ON "compensation_bookings"("target_session_id", "status");
CREATE INDEX "compensation_bookings_child_id_status_idx" ON "compensation_bookings"("child_id", "status");
-- One live booking per credit, and a kid is booked into a session at most once.
CREATE UNIQUE INDEX "compensation_bookings_live_credit" ON "compensation_bookings"("credit_id") WHERE "status" <> 'CANCELLED';
CREATE UNIQUE INDEX "compensation_bookings_live_child_session" ON "compensation_bookings"("child_id", "target_session_id") WHERE "status" <> 'CANCELLED';
ALTER TABLE "compensation_bookings" ADD CONSTRAINT "compensation_bookings_credit_id_fkey" FOREIGN KEY ("credit_id") REFERENCES "compensation_credits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "compensation_bookings" ADD CONSTRAINT "compensation_bookings_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "compensation_bookings" ADD CONSTRAINT "compensation_bookings_target_session_id_fkey" FOREIGN KEY ("target_session_id") REFERENCES "sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
