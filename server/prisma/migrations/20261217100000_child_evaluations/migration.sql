-- Quarterly child evaluation (PROG-01, PROG-02): skills the form asks about, one evaluation per child per quarter, and its ratings.
CREATE TYPE "EvaluationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'CONFIRMED', 'RETURNED');

CREATE TABLE "evaluation_skills" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "sequence" INTEGER NOT NULL,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "evaluation_skills_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "evaluation_skills_name_key" ON "evaluation_skills"("name");

CREATE TABLE "child_evaluations" (
    "id" UUID NOT NULL,
    "child_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "coach_id" UUID NOT NULL,
    "period" TEXT NOT NULL,
    "status" "EvaluationStatus" NOT NULL DEFAULT 'DRAFT',
    "strengths" TEXT,
    "improvement_areas" TEXT,
    "next_session_focus" TEXT,
    "coach_observation" TEXT,
    "overall" DECIMAL(2,1),
    "submitted_at" TIMESTAMPTZ(3),
    "reviewed_by" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "review_note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "child_evaluations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "child_evaluations_period" CHECK ("period" ~ '^[0-9]{4}-Q[1-4]$')
);
CREATE UNIQUE INDEX "child_evaluations_child_id_period_key" ON "child_evaluations"("child_id", "period");
CREATE INDEX "child_evaluations_coach_id_period_idx" ON "child_evaluations"("coach_id", "period");
CREATE INDEX "child_evaluations_status_idx" ON "child_evaluations"("status");
CREATE INDEX "child_evaluations_batch_id_period_idx" ON "child_evaluations"("batch_id", "period");
ALTER TABLE "child_evaluations" ADD CONSTRAINT "child_evaluations_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "child_evaluations" ADD CONSTRAINT "child_evaluations_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "child_evaluations" ADD CONSTRAINT "child_evaluations_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "coaches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "child_evaluations" ADD CONSTRAINT "child_evaluations_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "child_evaluation_scores" (
    "evaluation_id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "coach_rating" INTEGER,
    "final_rating" INTEGER,
    "notes" TEXT,
    CONSTRAINT "child_evaluation_scores_pkey" PRIMARY KEY ("evaluation_id", "skill_id"),
    CONSTRAINT "child_evaluation_scores_coach" CHECK ("coach_rating" IS NULL OR ("coach_rating" BETWEEN 1 AND 5)),
    CONSTRAINT "child_evaluation_scores_final" CHECK ("final_rating" IS NULL OR ("final_rating" BETWEEN 1 AND 5))
);
ALTER TABLE "child_evaluation_scores" ADD CONSTRAINT "child_evaluation_scores_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "child_evaluations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "child_evaluation_scores" ADD CONSTRAINT "child_evaluation_scores_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "evaluation_skills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The four skills the current coach screen asks about. Ordinary rows: the Super Coach can rename, add or switch them off.
INSERT INTO "evaluation_skills" ("id", "name", "description", "sequence", "updated_at") VALUES
  (gen_random_uuid(), 'Balance', 'Body control & stability', 1, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Jumping & Landing', 'Power & safe landing', 2, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Throwing & Catching', 'Focus, timing & hand-eye', 3, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Running', 'Speed, agility & movement', 4, CURRENT_TIMESTAMP);
