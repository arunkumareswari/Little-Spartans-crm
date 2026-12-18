-- Batch setup: regular coaches, coach-to-kid ratio and classes per term.
ALTER TABLE "batches"
  ADD COLUMN "default_coach_id" UUID,
  ADD COLUMN "default_coach2_id" UUID,
  ADD COLUMN "coaches_set_by" UUID,
  ADD COLUMN "kids_per_coach" INTEGER,
  ADD COLUMN "sessions_per_term" INTEGER;

ALTER TABLE "batches"
  ADD CONSTRAINT "batches_default_coach_id_fkey" FOREIGN KEY ("default_coach_id") REFERENCES "coaches"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "batches_default_coach2_id_fkey" FOREIGN KEY ("default_coach2_id") REFERENCES "coaches"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "batches_kids_per_coach_check" CHECK ("kids_per_coach" IS NULL OR "kids_per_coach" BETWEEN 1 AND 50),
  ADD CONSTRAINT "batches_sessions_per_term_check" CHECK ("sessions_per_term" IS NULL OR "sessions_per_term" BETWEEN 1 AND 200),
  ADD CONSTRAINT "batches_two_different_coaches_check" CHECK ("default_coach2_id" IS NULL OR "default_coach2_id" <> "default_coach_id");
