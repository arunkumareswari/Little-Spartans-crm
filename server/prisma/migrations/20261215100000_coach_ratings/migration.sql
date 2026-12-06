-- Coach rating entered by the Super Coach (COACH-03). One per coach per quarter; the scale is 1 to 5 in half steps.
CREATE TABLE "coach_ratings" (
    "id" UUID NOT NULL,
    "coach_id" UUID NOT NULL,
    "period" TEXT NOT NULL,
    "overall" DECIMAL(2,1) NOT NULL,
    "note" TEXT,
    "rated_by" UUID NOT NULL,
    "visible_to_coach_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "coach_ratings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "coach_ratings_scale" CHECK ("overall" >= 1 AND "overall" <= 5 AND ("overall" * 2) = floor("overall" * 2)),
    CONSTRAINT "coach_ratings_period" CHECK ("period" ~ '^[0-9]{4}-Q[1-4]$')
);

CREATE UNIQUE INDEX "coach_ratings_coach_id_period_key" ON "coach_ratings"("coach_id", "period");
CREATE INDEX "coach_ratings_period_idx" ON "coach_ratings"("period");

ALTER TABLE "coach_ratings" ADD CONSTRAINT "coach_ratings_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "coaches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "coach_ratings" ADD CONSTRAINT "coach_ratings_rated_by_fkey" FOREIGN KEY ("rated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
