-- Coach leave with two-step approval (COACH-04, BR-24, BR-25).
CREATE TYPE "LeaveType" AS ENUM ('FULL_DAY', 'HALF_DAY');
CREATE TYPE "LeaveHalf" AS ENUM ('MORNING', 'EVENING');
CREATE TYPE "LeaveStatus" AS ENUM ('PENDING_SUPER_COACH', 'RETURNED', 'REJECTED_BY_SUPER_COACH', 'PENDING_ADMIN', 'APPROVED', 'REJECTED', 'CANCELLED');

CREATE TABLE "coach_leaves" (
  "id" UUID NOT NULL,
  "coach_id" UUID NOT NULL,
  "date_from" DATE NOT NULL,
  "date_to" DATE NOT NULL,
  "leave_type" "LeaveType" NOT NULL DEFAULT 'FULL_DAY',
  "half" "LeaveHalf",
  "reason" TEXT NOT NULL,
  "status" "LeaveStatus" NOT NULL DEFAULT 'PENDING_SUPER_COACH',
  "sc_actor_id" UUID,
  "sc_at" TIMESTAMPTZ(3),
  "sc_comment" TEXT,
  "admin_actor_id" UUID,
  "admin_at" TIMESTAMPTZ(3),
  "admin_comment" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "coach_leaves_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "coach_leaves_date_order" CHECK ("date_from" <= "date_to"),
  CONSTRAINT "coach_leaves_half_shape" CHECK (("leave_type" = 'HALF_DAY' AND "half" IS NOT NULL AND "date_from" = "date_to") OR ("leave_type" = 'FULL_DAY' AND "half" IS NULL))
);
CREATE INDEX "coach_leaves_coach_id_status_idx" ON "coach_leaves"("coach_id", "status");
CREATE INDEX "coach_leaves_date_from_date_to_idx" ON "coach_leaves"("date_from", "date_to");
ALTER TABLE "coach_leaves" ADD CONSTRAINT "coach_leaves_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "coaches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
