-- Coach assignments (BR-23, BR-24, BR-27): a coach on a session, written only by a Super Coach.
CREATE TYPE "AssignmentRole" AS ENUM ('COACH_1', 'COACH_2', 'COACH_3', 'DEMO', 'TRAINEE');
CREATE TYPE "AssignmentStatus" AS ENUM ('ACTIVE', 'REMOVED');

CREATE TABLE "coach_assignments" (
  "id" UUID NOT NULL,
  "session_id" UUID NOT NULL,
  "coach_id" UUID NOT NULL,
  "role" "AssignmentRole" NOT NULL,
  "status" "AssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
  "assigned_by" UUID NOT NULL,
  "assigned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "removed_at" TIMESTAMPTZ(3),
  "removed_by" UUID,
  "remove_reason" TEXT,
  CONSTRAINT "coach_assignments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "coach_assignments_session_id_status_idx" ON "coach_assignments"("session_id", "status");
CREATE INDEX "coach_assignments_coach_id_status_idx" ON "coach_assignments"("coach_id", "status");

ALTER TABLE "coach_assignments" ADD CONSTRAINT "coach_assignments_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "coach_assignments" ADD CONSTRAINT "coach_assignments_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "coaches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- One live assignment per coach per session, and one live coach per COACH_n slot of a session.
CREATE UNIQUE INDEX "coach_assignments_live_coach" ON "coach_assignments"("session_id", "coach_id") WHERE "status" = 'ACTIVE';
CREATE UNIQUE INDEX "coach_assignments_live_slot" ON "coach_assignments"("session_id", "role") WHERE "status" = 'ACTIVE' AND "role" IN ('COACH_1', 'COACH_2', 'COACH_3');

-- Defence in depth for BR-23: whoever writes an assignment must hold the SUPER_COACH role.
CREATE FUNCTION coach_assignments_require_super_coach() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "user_roles" WHERE "user_id" = NEW."assigned_by" AND "role" = 'SUPER_COACH') THEN
    RAISE EXCEPTION 'Only a Super Coach can assign coaches (BR-23)';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER coach_assignments_super_coach_only BEFORE INSERT ON "coach_assignments"
  FOR EACH ROW EXECUTE FUNCTION coach_assignments_require_super_coach();
