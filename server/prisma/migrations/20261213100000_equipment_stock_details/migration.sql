-- Details the Location Inventory screen keeps per item and centre.
ALTER TABLE "center_equipment"
  ADD COLUMN "purchase_date" DATE,
  ADD COLUMN "remarks" TEXT,
  ADD COLUMN "image_url" TEXT;
