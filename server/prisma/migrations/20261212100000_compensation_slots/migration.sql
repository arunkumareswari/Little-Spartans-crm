-- Make-up slots the Admin creates, and the kids placed in them (each spends one compensation credit).
CREATE TABLE "compensation_slots" (
  "id" UUID NOT NULL,
  "center_id" UUID NOT NULL REFERENCES "centers"("id"),
  "program_id" UUID NOT NULL REFERENCES "programs"("id"),
  "batch_label" TEXT NOT NULL,
  "slot_date" DATE NOT NULL,
  "start_time" TEXT NOT NULL,
  "end_time" TEXT NOT NULL,
  "capacity" INTEGER NOT NULL CHECK ("capacity" > 0),
  "cancelled_at" TIMESTAMPTZ(3),
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "compensation_slots_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "compensation_slots_slot_date_idx" ON "compensation_slots"("slot_date");

CREATE TABLE "compensation_slot_bookings" (
  "id" UUID NOT NULL,
  "slot_id" UUID NOT NULL REFERENCES "compensation_slots"("id"),
  "credit_id" UUID NOT NULL REFERENCES "compensation_credits"("id"),
  "child_id" UUID NOT NULL REFERENCES "children"("id"),
  "note" TEXT,
  "released_at" TIMESTAMPTZ(3),
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "compensation_slot_bookings_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "compensation_slot_bookings_live_child" ON "compensation_slot_bookings"("slot_id", "child_id") WHERE "released_at" IS NULL;
CREATE UNIQUE INDEX "compensation_slot_bookings_live_credit" ON "compensation_slot_bookings"("credit_id") WHERE "released_at" IS NULL;
