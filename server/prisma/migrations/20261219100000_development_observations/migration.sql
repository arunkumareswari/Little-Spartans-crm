-- Development observations (the radar, PROG-04): dimensions, ticked observation lines, and a coach's observation of a child for the Super Coach to confirm.
-- CreateTable
CREATE TABLE "development_dimensions" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "development_dimensions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "observation_points" (
    "id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "observation_points_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "child_observations" (
    "id" UUID NOT NULL,
    "child_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "coach_id" UUID NOT NULL,
    "assessed_on" DATE NOT NULL,
    "key_observations" TEXT[],
    "coach_notes" TEXT,
    "status" "AchievementStatus" NOT NULL DEFAULT 'SUBMITTED',
    "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_by" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "review_note" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "child_observations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "child_observation_scores" (
    "observation_id" UUID NOT NULL,
    "dimension_id" UUID NOT NULL,
    "score" INTEGER NOT NULL,

    CONSTRAINT "child_observation_scores_pkey" PRIMARY KEY ("observation_id","dimension_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "development_dimensions_name_key" ON "development_dimensions"("name");

-- CreateIndex
CREATE UNIQUE INDEX "observation_points_text_key" ON "observation_points"("text");

-- CreateIndex
CREATE INDEX "child_observations_child_id_status_idx" ON "child_observations"("child_id", "status");

-- CreateIndex
CREATE INDEX "child_observations_status_submitted_at_idx" ON "child_observations"("status", "submitted_at");

-- CreateIndex
CREATE INDEX "child_observations_coach_id_idx" ON "child_observations"("coach_id");

-- AddForeignKey
ALTER TABLE "child_observations" ADD CONSTRAINT "child_observations_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_observations" ADD CONSTRAINT "child_observations_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_observations" ADD CONSTRAINT "child_observations_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "coaches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_observations" ADD CONSTRAINT "child_observations_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_observation_scores" ADD CONSTRAINT "child_observation_scores_observation_id_fkey" FOREIGN KEY ("observation_id") REFERENCES "child_observations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "child_observation_scores" ADD CONSTRAINT "child_observation_scores_dimension_id_fkey" FOREIGN KEY ("dimension_id") REFERENCES "development_dimensions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "child_observation_scores" ADD CONSTRAINT "child_observation_scores_range" CHECK ("score" BETWEEN 0 AND 100 AND "score" % 5 = 0);
-- One open observation per child.
CREATE UNIQUE INDEX "child_observations_open" ON "child_observations"("child_id") WHERE "status" = 'SUBMITTED';

-- The nine axes and six lines the coach screen shows today. Ordinary rows: the Super Coach can rename, add or switch them off.
INSERT INTO "development_dimensions" ("id", "name", "sequence", "updated_at") VALUES
  (gen_random_uuid(), 'Balance', 1, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Coordination', 2, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Agility', 3, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Strength', 4, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Flexibility', 5, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Stamina', 6, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Focus', 7, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Confidence', 8, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Instructions', 9, CURRENT_TIMESTAMP);
INSERT INTO "observation_points" ("id", "text", "sequence", "updated_at") VALUES
  (gen_random_uuid(), 'Good balance and body control', 1, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Improved coordination and agility', 2, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Shows great teamwork', 3, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Needs a little more endurance', 4, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Quick reaction to audio cues', 5, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'Maintains focus during coach demonstrations', 6, CURRENT_TIMESTAMP);
