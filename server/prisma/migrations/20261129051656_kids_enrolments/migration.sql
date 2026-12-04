-- CreateEnum
CREATE TYPE "Relationship" AS ENUM ('MOTHER', 'FATHER', 'GUARDIAN', 'OTHER');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('FEMALE', 'MALE', 'OTHER');

-- CreateEnum
CREATE TYPE "ChildStatus" AS ENUM ('ACTIVE', 'ANONYMISED');

-- CreateEnum
CREATE TYPE "ConsentPurpose" AS ENUM ('DATA_PROCESSING', 'PHOTO_VIDEO_CAPTURE', 'WHATSAPP_UTILITY');

-- CreateEnum
CREATE TYPE "ConsentMethod" AS ENUM ('PAPER', 'PORTAL_CHECKBOX');

-- CreateEnum
CREATE TYPE "EnrolmentStatus" AS ENUM ('ACTIVE', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "EnrolmentSource" AS ENUM ('MANUAL');

-- CreateTable
CREATE TABLE "parents" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "phone_e164" TEXT NOT NULL,
    "email" TEXT,
    "relationship" "Relationship" NOT NULL,
    "whatsapp_opt_in" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,

    CONSTRAINT "parents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "children" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT,
    "dob" DATE NOT NULL,
    "gender" "Gender",
    "special_needs" BOOLEAN NOT NULL DEFAULT false,
    "special_needs_notes_enc" BYTEA,
    "medical_notes_enc" BYTEA,
    "status" "ChildStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,

    CONSTRAINT "children_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guardianships" (
    "parent_id" UUID NOT NULL,
    "child_id" UUID NOT NULL,
    "is_primary" BOOLEAN NOT NULL,
    "can_consent" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guardianships_pkey" PRIMARY KEY ("parent_id","child_id")
);

-- CreateTable
CREATE TABLE "consents" (
    "id" UUID NOT NULL,
    "child_id" UUID NOT NULL,
    "parent_id" UUID NOT NULL,
    "purpose" "ConsentPurpose" NOT NULL,
    "policy_version" TEXT NOT NULL,
    "method" "ConsentMethod" NOT NULL,
    "evidence_note" TEXT,
    "recorded_by" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawn_at" TIMESTAMPTZ(3),

    CONSTRAINT "consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enrolments" (
    "id" UUID NOT NULL,
    "child_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "renewal_of_id" UUID,
    "term_no" INTEGER NOT NULL DEFAULT 1,
    "source" "EnrolmentSource" NOT NULL DEFAULT 'MANUAL',
    "payment_note" TEXT,
    "start_date" DATE NOT NULL,
    "first_session_date" DATE NOT NULL,
    "base_end_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "sessions_total" INTEGER NOT NULL,
    "status" "EnrolmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "age_band_override_reason" TEXT,
    "withdrawn_on" DATE,
    "withdraw_reason" TEXT,
    "activated_by" UUID NOT NULL,
    "activated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "enrolments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "id_sequences" (
    "name" TEXT NOT NULL,
    "value" INTEGER NOT NULL,

    CONSTRAINT "id_sequences_pkey" PRIMARY KEY ("name")
);

-- CreateIndex
CREATE UNIQUE INDEX "parents_user_id_key" ON "parents"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "parents_phone_e164_key" ON "parents"("phone_e164");

-- CreateIndex
CREATE UNIQUE INDEX "children_code_key" ON "children"("code");

-- CreateIndex
CREATE INDEX "children_first_name_idx" ON "children"("first_name");

-- CreateIndex
CREATE INDEX "children_last_name_idx" ON "children"("last_name");

-- CreateIndex
CREATE INDEX "guardianships_child_id_idx" ON "guardianships"("child_id");

-- CreateIndex
CREATE INDEX "consents_child_id_purpose_idx" ON "consents"("child_id", "purpose");

-- CreateIndex
CREATE UNIQUE INDEX "enrolments_renewal_of_id_key" ON "enrolments"("renewal_of_id");

-- CreateIndex
CREATE INDEX "enrolments_batch_id_status_idx" ON "enrolments"("batch_id", "status");

-- CreateIndex
CREATE INDEX "enrolments_child_id_idx" ON "enrolments"("child_id");

-- CreateIndex
CREATE INDEX "enrolments_end_date_idx" ON "enrolments"("end_date");

-- AddForeignKey
ALTER TABLE "parents" ADD CONSTRAINT "parents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guardianships" ADD CONSTRAINT "guardianships_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "parents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guardianships" ADD CONSTRAINT "guardianships_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consents" ADD CONSTRAINT "consents_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consents" ADD CONSTRAINT "consents_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "parents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_renewal_of_id_fkey" FOREIGN KEY ("renewal_of_id") REFERENCES "enrolments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Business-rule guards that Prisma cannot express (plan 03, section 4).
CREATE UNIQUE INDEX "one_primary_guardian" ON "guardianships"("child_id") WHERE "is_primary";

ALTER TABLE "enrolments"
  ADD CONSTRAINT "enrolments_sessions_total_range" CHECK ("sessions_total" BETWEEN 1 AND 200),
  ADD CONSTRAINT "enrolments_end_after_base" CHECK ("end_date" >= "base_end_date"),
  ADD CONSTRAINT "enrolments_base_after_first" CHECK ("base_end_date" >= "first_session_date"),
  ADD CONSTRAINT "enrolments_first_after_start" CHECK ("first_session_date" >= "start_date"),
  ADD CONSTRAINT "enrolments_withdrawn_shape" CHECK (("status" = 'WITHDRAWN') = ("withdrawn_on" IS NOT NULL));
