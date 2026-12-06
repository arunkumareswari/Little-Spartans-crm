-- Badges, milestones and the achievements a coach submits for the Super Coach to verify (PROG-02, PROG-03).
-- CreateEnum
CREATE TYPE "AchievementKind" AS ENUM ('BADGE', 'MILESTONE');

-- CreateEnum
CREATE TYPE "AchievementStatus" AS ENUM ('SUBMITTED', 'CONFIRMED', 'RETURNED', 'REJECTED');

-- CreateTable
CREATE TABLE "badges" (
    "id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT,
    "rubric_criteria" TEXT,
    "age_group" TEXT,
    "icon_type" TEXT NOT NULL DEFAULT 'star',
    "color" TEXT,
    "demonstrates" TEXT[],
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "badges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milestones" (
    "id" UUID NOT NULL,
    "program_id" UUID,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT,
    "age_group" TEXT,
    "icon_type" TEXT NOT NULL DEFAULT 'star',
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "milestones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "child_badge_progress" (
    "child_id" UUID NOT NULL,
    "badge_id" UUID NOT NULL,
    "progress_pct" INTEGER NOT NULL,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "child_badge_progress_pkey" PRIMARY KEY ("child_id","badge_id")
);

-- CreateTable
CREATE TABLE "child_achievements" (
    "id" UUID NOT NULL,
    "kind" "AchievementKind" NOT NULL,
    "child_id" UUID NOT NULL,
    "badge_id" UUID,
    "milestone_id" UUID,
    "batch_id" UUID NOT NULL,
    "coach_id" UUID NOT NULL,
    "session_date" DATE NOT NULL,
    "evidence_notes" TEXT,
    "demonstrated" TEXT[],
    "status" "AchievementStatus" NOT NULL DEFAULT 'SUBMITTED',
    "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_by" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "review_note" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "child_achievements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "badges_program_id_name_key" ON "badges"("program_id", "name");

-- CreateIndex
CREATE INDEX "child_achievements_child_id_status_idx" ON "child_achievements"("child_id", "status");

-- CreateIndex
CREATE INDEX "child_achievements_status_submitted_at_idx" ON "child_achievements"("status", "submitted_at");

-- CreateIndex
CREATE INDEX "child_achievements_coach_id_idx" ON "child_achievements"("coach_id");

-- AddForeignKey
ALTER TABLE "badges" ADD CONSTRAINT "badges_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_badge_progress" ADD CONSTRAINT "child_badge_progress_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_badge_progress" ADD CONSTRAINT "child_badge_progress_badge_id_fkey" FOREIGN KEY ("badge_id") REFERENCES "badges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_badge_progress" ADD CONSTRAINT "child_badge_progress_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_achievements" ADD CONSTRAINT "child_achievements_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_achievements" ADD CONSTRAINT "child_achievements_badge_id_fkey" FOREIGN KEY ("badge_id") REFERENCES "badges"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_achievements" ADD CONSTRAINT "child_achievements_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "milestones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_achievements" ADD CONSTRAINT "child_achievements_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_achievements" ADD CONSTRAINT "child_achievements_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "coaches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_achievements" ADD CONSTRAINT "child_achievements_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "child_achievements" ADD CONSTRAINT "child_achievements_kind_item" CHECK (
  ("kind" = 'BADGE' AND "badge_id" IS NOT NULL AND "milestone_id" IS NULL) OR
  ("kind" = 'MILESTONE' AND "milestone_id" IS NOT NULL AND "badge_id" IS NULL));
ALTER TABLE "child_badge_progress" ADD CONSTRAINT "child_badge_progress_pct" CHECK ("progress_pct" BETWEEN 0 AND 100);
-- One open submission and one confirmed result per child and item.
CREATE UNIQUE INDEX "child_achievements_open_badge" ON "child_achievements"("child_id", "badge_id") WHERE "status" = 'SUBMITTED' AND "badge_id" IS NOT NULL;
CREATE UNIQUE INDEX "child_achievements_done_badge" ON "child_achievements"("child_id", "badge_id") WHERE "status" = 'CONFIRMED' AND "badge_id" IS NOT NULL;
CREATE UNIQUE INDEX "child_achievements_open_milestone" ON "child_achievements"("child_id", "milestone_id") WHERE "status" = 'SUBMITTED' AND "milestone_id" IS NOT NULL;
CREATE UNIQUE INDEX "child_achievements_done_milestone" ON "child_achievements"("child_id", "milestone_id") WHERE "status" = 'CONFIRMED' AND "milestone_id" IS NOT NULL;
