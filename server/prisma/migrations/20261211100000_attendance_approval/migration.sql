-- Coach marks wait for the Admin's approval. Marks that already exist stay as they are: approved.
CREATE TYPE "AttendanceApproval" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
ALTER TABLE "attendance"
  ADD COLUMN "approval_status" "AttendanceApproval" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN "reviewed_by" UUID,
  ADD COLUMN "reviewed_at" TIMESTAMPTZ(3),
  ADD COLUMN "review_note" TEXT;
CREATE INDEX "attendance_approval_status_idx" ON "attendance"("approval_status");
