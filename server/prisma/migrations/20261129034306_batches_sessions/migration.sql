-- CreateEnum
CREATE TYPE "BatchStatus" AS ENUM ('ACTIVE', 'PAUSED', 'CLOSED');

-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'CANCELLED', 'RESCHEDULED', 'HOLIDAY');

-- CreateEnum
CREATE TYPE "SessionOrigin" AS ENUM ('REGULAR', 'RESCHEDULE');

-- CreateEnum
CREATE TYPE "HolidayScope" AS ENUM ('GLOBAL', 'CENTER', 'BATCH');

-- CreateEnum
CREATE TYPE "HolidayReason" AS ENUM ('PUBLIC', 'RAIN', 'OTHER');

-- CreateTable
CREATE TABLE "batches" (
    "id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "center_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "days_of_week" INTEGER[],
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "status" "BatchStatus" NOT NULL DEFAULT 'ACTIVE',
    "generated_through" DATE,
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,

    CONSTRAINT "batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "origin" "SessionOrigin" NOT NULL DEFAULT 'REGULAR',
    "occurrence_date" DATE,
    "session_date" DATE NOT NULL,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "SessionStatus" NOT NULL DEFAULT 'SCHEDULED',
    "holiday_id" UUID,
    "rescheduled_to_session_id" UUID,
    "cancel_reason" TEXT,
    "comp_credit_granted" BOOLEAN NOT NULL DEFAULT false,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancelled_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "holidays" (
    "id" UUID NOT NULL,
    "scope" "HolidayScope" NOT NULL,
    "center_id" UUID,
    "batch_id" UUID,
    "date_from" DATE NOT NULL,
    "date_to" DATE NOT NULL,
    "reason" "HolidayReason" NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "holidays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "domain_events" (
    "id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(3),

    CONSTRAINT "domain_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "batches_center_id_status_idx" ON "batches"("center_id", "status");

-- CreateIndex
CREATE INDEX "batches_program_id_status_idx" ON "batches"("program_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_rescheduled_to_session_id_key" ON "sessions"("rescheduled_to_session_id");

-- CreateIndex
CREATE INDEX "sessions_session_date_idx" ON "sessions"("session_date");

-- CreateIndex
CREATE INDEX "sessions_batch_id_session_date_idx" ON "sessions"("batch_id", "session_date");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_batch_id_occurrence_date_key" ON "sessions"("batch_id", "occurrence_date");

-- CreateIndex
CREATE INDEX "holidays_date_from_date_to_idx" ON "holidays"("date_from", "date_to");

-- CreateIndex
CREATE INDEX "domain_events_processed_at_created_at_idx" ON "domain_events"("processed_at", "created_at");

-- AddForeignKey
ALTER TABLE "batches" ADD CONSTRAINT "batches_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batches" ADD CONSTRAINT "batches_center_id_fkey" FOREIGN KEY ("center_id") REFERENCES "centers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_holiday_id_fkey" FOREIGN KEY ("holiday_id") REFERENCES "holidays"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_rescheduled_to_session_id_fkey" FOREIGN KEY ("rescheduled_to_session_id") REFERENCES "sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_center_id_fkey" FOREIGN KEY ("center_id") REFERENCES "centers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ─── Integrity rules the application also enforces (defence in depth) ───

-- Batch: valid time order, weekday values, sane capacity (plan S-01..S-04).
ALTER TABLE "batches" ADD CONSTRAINT "batches_time_order_chk" CHECK ("end_time" > "start_time");
ALTER TABLE "batches" ADD CONSTRAINT "batches_time_format_chk"
  CHECK ("start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "end_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
ALTER TABLE "batches" ADD CONSTRAINT "batches_days_chk"
  CHECK (cardinality("days_of_week") BETWEEN 1 AND 7 AND "days_of_week" <@ ARRAY[1,2,3,4,5,6,7]);
ALTER TABLE "batches" ADD CONSTRAINT "batches_capacity_chk" CHECK ("capacity" BETWEEN 1 AND 40);
ALTER TABLE "batches" ADD CONSTRAINT "batches_valid_range_chk" CHECK ("valid_to" IS NULL OR "valid_to" >= "valid_from");

-- Session: ends after it starts.
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_time_order_chk" CHECK ("end_at" > "start_at");

-- Holiday: scope decides which target column is set; dates are ordered.
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_scope_chk" CHECK (
  ("scope" = 'GLOBAL' AND "center_id" IS NULL AND "batch_id" IS NULL) OR
  ("scope" = 'CENTER' AND "center_id" IS NOT NULL AND "batch_id" IS NULL) OR
  ("scope" = 'BATCH'  AND "batch_id"  IS NOT NULL AND "center_id" IS NULL)
);
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_dates_chk" CHECK ("date_to" >= "date_from");
