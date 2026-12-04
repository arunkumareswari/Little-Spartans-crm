-- Equipment: master list, stock per centre, and coach requests (EQP-01..03).
CREATE TYPE "EquipmentRequestType" AS ENUM ('NEW', 'ADDITIONAL', 'REPLACEMENT', 'DAMAGED', 'MISSING');
CREATE TYPE "EquipmentRequestStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'FULFILLED', 'CANCELLED');

CREATE TABLE "equipment_items" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "unit" TEXT NOT NULL DEFAULT 'pcs',
  "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  "created_by" UUID,
  CONSTRAINT "equipment_items_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "equipment_items_name_key" ON "equipment_items"("name");

CREATE TABLE "center_equipment" (
  "id" UUID NOT NULL,
  "center_id" UUID NOT NULL,
  "item_id" UUID NOT NULL,
  "qty_good" INTEGER NOT NULL DEFAULT 0,
  "qty_needs_maintenance" INTEGER NOT NULL DEFAULT 0,
  "qty_damaged" INTEGER NOT NULL DEFAULT 0,
  "qty_missing" INTEGER NOT NULL DEFAULT 0,
  "last_verified_at" TIMESTAMPTZ(3),
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  "updated_by" UUID,
  CONSTRAINT "center_equipment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "center_equipment_qty_non_negative" CHECK ("qty_good" >= 0 AND "qty_needs_maintenance" >= 0 AND "qty_damaged" >= 0 AND "qty_missing" >= 0)
);
CREATE UNIQUE INDEX "center_equipment_center_id_item_id_key" ON "center_equipment"("center_id", "item_id");
ALTER TABLE "center_equipment" ADD CONSTRAINT "center_equipment_center_id_fkey" FOREIGN KEY ("center_id") REFERENCES "centers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "center_equipment" ADD CONSTRAINT "center_equipment_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "equipment_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "equipment_requests" (
  "id" UUID NOT NULL,
  "center_id" UUID NOT NULL,
  "coach_id" UUID NOT NULL,
  "item_id" UUID NOT NULL,
  "type" "EquipmentRequestType" NOT NULL,
  "qty" INTEGER NOT NULL,
  "approved_qty" INTEGER,
  "notes" TEXT,
  "status" "EquipmentRequestStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
  "reviewed_by" UUID,
  "reviewed_at" TIMESTAMPTZ(3),
  "review_note" TEXT,
  "fulfilled_by" UUID,
  "fulfilled_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "equipment_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "equipment_requests_qty_positive" CHECK ("qty" > 0 AND ("approved_qty" IS NULL OR "approved_qty" > 0))
);
CREATE INDEX "equipment_requests_center_id_status_idx" ON "equipment_requests"("center_id", "status");
CREATE INDEX "equipment_requests_coach_id_idx" ON "equipment_requests"("coach_id");
ALTER TABLE "equipment_requests" ADD CONSTRAINT "equipment_requests_center_id_fkey" FOREIGN KEY ("center_id") REFERENCES "centers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "equipment_requests" ADD CONSTRAINT "equipment_requests_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "coaches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "equipment_requests" ADD CONSTRAINT "equipment_requests_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "equipment_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
