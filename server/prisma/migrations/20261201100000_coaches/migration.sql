-- Module 4: coach profile and restricted KYC (docs/design/modules/04_coaches.md).

CREATE TYPE "CoachStatus" AS ENUM ('ACTIVE', 'ON_LEAVE', 'LEFT');
CREATE TYPE "EmploymentType" AS ENUM ('FULL_TIME', 'PART_TIME', 'FREELANCE');

CREATE TABLE "coaches" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "dob" DATE,
    "gender" "Gender",
    "address" TEXT,
    "whatsapp_e164" TEXT,
    "specialization" TEXT,
    "experience_years" INTEGER NOT NULL DEFAULT 0,
    "qualifications" TEXT,
    "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "employment_type" "EmploymentType" NOT NULL DEFAULT 'FULL_TIME',
    "joined_on" DATE NOT NULL,
    "status" "CoachStatus" NOT NULL DEFAULT 'ACTIVE',
    "left_on" DATE,
    "left_reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,

    CONSTRAINT "coaches_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "coaches_experience_check" CHECK ("experience_years" BETWEEN 0 AND 60),
    CONSTRAINT "coaches_left_check" CHECK (("status" = 'LEFT') = ("left_on" IS NOT NULL))
);

CREATE TABLE "coach_sensitive" (
    "coach_id" UUID NOT NULL,
    "aadhaar_enc" BYTEA,
    "pan_enc" BYTEA,
    "bank_account_enc" BYTEA,
    "ifsc_enc" BYTEA,
    "bank_name_enc" BYTEA,
    "account_holder_enc" BYTEA,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "coach_sensitive_pkey" PRIMARY KEY ("coach_id")
);

CREATE UNIQUE INDEX "coaches_user_id_key" ON "coaches"("user_id");
CREATE UNIQUE INDEX "coaches_code_key" ON "coaches"("code");
CREATE INDEX "coaches_status_idx" ON "coaches"("status");

ALTER TABLE "coaches" ADD CONSTRAINT "coaches_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "coach_sensitive" ADD CONSTRAINT "coach_sensitive_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "coaches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
