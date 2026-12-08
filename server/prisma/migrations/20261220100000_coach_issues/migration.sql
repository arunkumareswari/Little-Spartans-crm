-- Faculty issues the Super Coach reports about a coach (CI-01..CI-05); the Admin resolves them.
-- CreateEnum
CREATE TYPE "CoachIssueType" AS ENUM ('PUNCTUALITY', 'CURRICULUM', 'PARENT_INTERACTION', 'EQUIPMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "CoachIssuePriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "CoachIssueStatus" AS ENUM ('OPEN', 'RESOLVED');

-- CreateTable
CREATE TABLE "coach_issues" (
    "id" UUID NOT NULL,
    "coach_id" UUID NOT NULL,
    "center_id" UUID,
    "type" "CoachIssueType" NOT NULL,
    "priority" "CoachIssuePriority" NOT NULL,
    "description" TEXT NOT NULL,
    "status" "CoachIssueStatus" NOT NULL DEFAULT 'OPEN',
    "reported_by" UUID NOT NULL,
    "resolved_by" UUID,
    "resolved_at" TIMESTAMPTZ(3),
    "resolution_note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "coach_issues_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "coach_issues_status_created_at_idx" ON "coach_issues"("status", "created_at");

-- CreateIndex
CREATE INDEX "coach_issues_coach_id_idx" ON "coach_issues"("coach_id");

-- AddForeignKey
ALTER TABLE "coach_issues" ADD CONSTRAINT "coach_issues_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "coaches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coach_issues" ADD CONSTRAINT "coach_issues_center_id_fkey" FOREIGN KEY ("center_id") REFERENCES "centers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coach_issues" ADD CONSTRAINT "coach_issues_reported_by_fkey" FOREIGN KEY ("reported_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coach_issues" ADD CONSTRAINT "coach_issues_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
