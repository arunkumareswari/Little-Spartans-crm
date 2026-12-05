-- Fields and the waiting list of the Training Batches screen.
ALTER TABLE "batches"
  ADD COLUMN "description" TEXT,
  ADD COLUMN "age_label" TEXT,
  ADD COLUMN "level" TEXT;

CREATE TABLE "batch_waitlist" (
  "id" UUID NOT NULL,
  "batch_id" UUID NOT NULL,
  "child_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_by" UUID NOT NULL,
  CONSTRAINT "batch_waitlist_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "batch_waitlist_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE CASCADE,
  CONSTRAINT "batch_waitlist_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX "batch_waitlist_batch_id_child_id_key" ON "batch_waitlist"("batch_id", "child_id");
