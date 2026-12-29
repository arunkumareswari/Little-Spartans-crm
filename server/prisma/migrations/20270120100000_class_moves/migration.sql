-- One class of a kid attended at another location of the same program.
CREATE TABLE "class_moves" (
  "id" UUID NOT NULL,
  "child_id" UUID NOT NULL REFERENCES "children"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "enrolment_id" UUID NOT NULL REFERENCES "enrolments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "from_session_id" UUID NOT NULL REFERENCES "sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "to_session_id" UUID NOT NULL REFERENCES "sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "cancelled_at" TIMESTAMPTZ(3),
  "cancelled_by" UUID,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "class_moves_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "class_moves_from_session_id_idx" ON "class_moves"("from_session_id");
CREATE INDEX "class_moves_to_session_id_idx" ON "class_moves"("to_session_id");
CREATE INDEX "class_moves_child_id_idx" ON "class_moves"("child_id");
CREATE UNIQUE INDEX "class_moves_one_live_per_class" ON "class_moves"("child_id", "from_session_id") WHERE "cancelled_at" IS NULL;
GRANT SELECT, INSERT, UPDATE ON "class_moves" TO ls_app;
