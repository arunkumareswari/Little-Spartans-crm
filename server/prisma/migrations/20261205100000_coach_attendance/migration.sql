-- Coach check-in and check-out per session (SESS-03).
CREATE TYPE "CoachAttendanceStatus" AS ENUM ('PRESENT', 'LATE');

CREATE TABLE "coach_attendance" (
  "id" UUID NOT NULL,
  "session_id" UUID NOT NULL,
  "coach_id" UUID NOT NULL,
  "check_in_at" TIMESTAMPTZ(3) NOT NULL,
  "check_out_at" TIMESTAMPTZ(3),
  "check_in_lat" DECIMAL(9,6),
  "check_in_lng" DECIMAL(9,6),
  "status" "CoachAttendanceStatus" NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "coach_attendance_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "coach_attendance_checkout_order" CHECK ("check_out_at" IS NULL OR "check_out_at" >= "check_in_at"),
  CONSTRAINT "coach_attendance_geo_range" CHECK (("check_in_lat" IS NULL OR "check_in_lat" BETWEEN -90 AND 90) AND ("check_in_lng" IS NULL OR "check_in_lng" BETWEEN -180 AND 180))
);
CREATE UNIQUE INDEX "coach_attendance_session_id_coach_id_key" ON "coach_attendance"("session_id", "coach_id");
CREATE INDEX "coach_attendance_coach_id_check_in_at_idx" ON "coach_attendance"("coach_id", "check_in_at");
ALTER TABLE "coach_attendance" ADD CONSTRAINT "coach_attendance_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "coach_attendance" ADD CONSTRAINT "coach_attendance_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "coaches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
