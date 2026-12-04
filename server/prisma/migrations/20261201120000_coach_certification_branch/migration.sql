-- The coach card shows a headline certification; the bank branch is kept with the other bank details (encrypted).
ALTER TABLE "coaches" ADD COLUMN "certification" TEXT;
ALTER TABLE "coach_sensitive" ADD COLUMN "branch_enc" BYTEA;
