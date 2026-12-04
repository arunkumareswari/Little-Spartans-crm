-- CreateEnum
CREATE TYPE "LeadSource" AS ENUM ('WEBSITE', 'WHATSAPP', 'INSTAGRAM', 'PHONE', 'WALK_IN', 'REFERRAL');

-- CreateEnum
CREATE TYPE "LeadStage" AS ENUM ('NEW', 'CONTACTED', 'DEMO_REQUESTED', 'DEMO_ATTENDED', 'DEMO_NO_SHOW', 'CONVERTED', 'LOST', 'CLOSED');

-- CreateEnum
CREATE TYPE "LeadActivityType" AS ENUM ('CALL', 'NOTE', 'WHATSAPP_OUT', 'WHATSAPP_IN', 'STAGE_CHANGE', 'SYSTEM');

-- CreateEnum
CREATE TYPE "DemoStatus" AS ENUM ('BOOKED', 'ATTENDED', 'NO_SHOW', 'CANCELLED', 'RESCHEDULED');

-- CreateEnum
CREATE TYPE "DemoBookedVia" AS ENUM ('ADMIN', 'WEBSITE', 'WHATSAPP');

-- CreateTable
CREATE TABLE "leads" (
    "id" UUID NOT NULL,
    "source" "LeadSource" NOT NULL,
    "source_ref" TEXT,
    "parent_name" TEXT NOT NULL,
    "phone_e164" TEXT NOT NULL,
    "email" TEXT,
    "child_name" TEXT,
    "child_age_months" INTEGER,
    "program_interest_id" UUID,
    "preferred_center_id" UUID,
    "stage" "LeadStage" NOT NULL DEFAULT 'NEW',
    "priority_flag" BOOLEAN NOT NULL DEFAULT false,
    "last_response_at" TIMESTAMPTZ(3) NOT NULL,
    "lost_reason" TEXT,
    "closed_reason" TEXT,
    "consent_at" TIMESTAMPTZ(3),
    "notes" TEXT,
    "created_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "leads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_activities" (
    "id" UUID NOT NULL,
    "lead_id" UUID NOT NULL,
    "type" "LeadActivityType" NOT NULL,
    "body" TEXT,
    "counts_as_response" BOOLEAN NOT NULL DEFAULT false,
    "actor_user_id" UUID,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "demo_bookings" (
    "id" UUID NOT NULL,
    "lead_id" UUID NOT NULL,
    "center_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "session_id" UUID,
    "demo_date" DATE NOT NULL,
    "start_time" TEXT NOT NULL,
    "child_name" TEXT NOT NULL,
    "child_age_months" INTEGER NOT NULL,
    "status" "DemoStatus" NOT NULL DEFAULT 'BOOKED',
    "booked_via" "DemoBookedVia" NOT NULL DEFAULT 'ADMIN',
    "rebook_of_id" UUID,
    "cancel_reason" TEXT,
    "marked_by" UUID,
    "marked_at" TIMESTAMPTZ(3),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "demo_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "leads_stage_last_response_at_idx" ON "leads"("stage", "last_response_at");

-- CreateIndex
CREATE INDEX "leads_phone_e164_idx" ON "leads"("phone_e164");

-- CreateIndex
CREATE INDEX "leads_created_at_idx" ON "leads"("created_at");

-- CreateIndex
CREATE INDEX "lead_activities_lead_id_occurred_at_idx" ON "lead_activities"("lead_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "demo_bookings_rebook_of_id_key" ON "demo_bookings"("rebook_of_id");

-- CreateIndex
CREATE INDEX "demo_bookings_demo_date_status_idx" ON "demo_bookings"("demo_date", "status");

-- CreateIndex
CREATE INDEX "demo_bookings_center_id_demo_date_idx" ON "demo_bookings"("center_id", "demo_date");

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_program_interest_id_fkey" FOREIGN KEY ("program_interest_id") REFERENCES "programs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_preferred_center_id_fkey" FOREIGN KEY ("preferred_center_id") REFERENCES "centers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_activities" ADD CONSTRAINT "lead_activities_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demo_bookings" ADD CONSTRAINT "demo_bookings_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demo_bookings" ADD CONSTRAINT "demo_bookings_center_id_fkey" FOREIGN KEY ("center_id") REFERENCES "centers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demo_bookings" ADD CONSTRAINT "demo_bookings_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demo_bookings" ADD CONSTRAINT "demo_bookings_rebook_of_id_fkey" FOREIGN KEY ("rebook_of_id") REFERENCES "demo_bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ─── Constraints Prisma cannot express (plan 02_leads_demos.md §3) ───

-- L-03 / BR-04: one open lead per phone number, even if two requests race.
CREATE UNIQUE INDEX "leads_one_open_per_phone"
  ON "leads"("phone_e164")
  WHERE "stage" IN ('NEW', 'CONTACTED', 'DEMO_REQUESTED', 'DEMO_ATTENDED', 'DEMO_NO_SHOW');

-- D-02: one live (BOOKED) demo per lead.
CREATE UNIQUE INDEX "demo_bookings_one_live_per_lead"
  ON "demo_bookings"("lead_id")
  WHERE "status" = 'BOOKED';

ALTER TABLE "leads"
  ADD CONSTRAINT "leads_child_age_range" CHECK ("child_age_months" IS NULL OR ("child_age_months" BETWEEN 0 AND 216)),
  ADD CONSTRAINT "leads_lost_needs_reason" CHECK ("stage" <> 'LOST' OR "lost_reason" IS NOT NULL),
  ADD CONSTRAINT "leads_closed_needs_reason" CHECK ("stage" <> 'CLOSED' OR "closed_reason" IS NOT NULL);

ALTER TABLE "demo_bookings"
  ADD CONSTRAINT "demo_bookings_child_age_range" CHECK ("child_age_months" BETWEEN 0 AND 216),
  ADD CONSTRAINT "demo_bookings_start_time_format" CHECK ("start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD CONSTRAINT "demo_bookings_cancel_needs_reason" CHECK ("status" <> 'CANCELLED' OR "cancel_reason" IS NOT NULL);
