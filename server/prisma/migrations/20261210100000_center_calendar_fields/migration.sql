-- Fields of the Center Management and Academic Calendar screens.
ALTER TABLE "centers"
  ADD COLUMN "code" TEXT,
  ADD COLUMN "state" TEXT,
  ADD COLUMN "pin_code" TEXT,
  ADD COLUMN "operating_days" TEXT,
  ADD COLUMN "operating_hours" TEXT,
  ADD COLUMN "capacity" INTEGER CHECK ("capacity" IS NULL OR "capacity" > 0);
CREATE UNIQUE INDEX "centers_code_key" ON "centers"("code");

ALTER TABLE "holidays" ADD COLUMN "category" TEXT;

CREATE TABLE "app_settings" (
  "key" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "updated_by" UUID NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);
