-- Fields the Sports Programs and Academy Locations screens edit.
ALTER TABLE "programs"
  ADD COLUMN "category" TEXT,
  ADD COLUMN "skill_level" TEXT,
  ADD COLUMN "program_type" TEXT,
  ADD COLUMN "duration_label" TEXT,
  ADD COLUMN "age_label" TEXT,
  ADD COLUMN "highlights" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "objectives" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "cover_image" TEXT,
  ADD COLUMN "center_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];

ALTER TABLE "centers"
  ADD COLUMN "city" TEXT,
  ADD COLUMN "courts" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
