-- Photo taken at coach check-in and check-out. The file lives in the file store; the row keeps its key.
-- When no photo could be taken (camera unavailable), the reason is kept instead.
ALTER TABLE "coach_attendance"
  ADD COLUMN "check_in_photo_key" TEXT,
  ADD COLUMN "check_out_photo_key" TEXT,
  ADD COLUMN "check_in_photo_note" TEXT,
  ADD COLUMN "check_out_photo_note" TEXT;
