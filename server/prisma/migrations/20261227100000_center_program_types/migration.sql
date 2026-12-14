-- What a centre runs: after-school classes, school programs, or both. Existing centres stay after-school.
CREATE TYPE "CenterProgramType" AS ENUM ('AFTER_SCHOOL', 'SCHOOL');
ALTER TABLE "centers" ADD COLUMN "program_types" "CenterProgramType"[] NOT NULL DEFAULT ARRAY['AFTER_SCHOOL']::"CenterProgramType"[];
