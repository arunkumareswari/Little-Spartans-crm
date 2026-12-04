-- Attendance: one mark per kid per session (SESS-01, SESS-04).
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT');

CREATE TABLE "attendance" (
  "id" UUID NOT NULL,
  "session_id" UUID NOT NULL,
  "child_id" UUID NOT NULL,
  "enrolment_id" UUID NOT NULL,
  "status" "AttendanceStatus" NOT NULL,
  "marked_by" UUID NOT NULL,
  "marked_at" TIMESTAMPTZ(3) NOT NULL,
  "override_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "attendance_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "attendance_session_id_child_id_key" ON "attendance"("session_id", "child_id");
CREATE INDEX "attendance_child_id_session_id_idx" ON "attendance"("child_id", "session_id");
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_enrolment_id_fkey" FOREIGN KEY ("enrolment_id") REFERENCES "enrolments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
