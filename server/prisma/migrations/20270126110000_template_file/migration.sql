-- The photo, video or PDF saved on a template with a file header; campaigns start with it.
ALTER TABLE "whatsapp_templates" ADD COLUMN "media_key" TEXT, ADD COLUMN "media_type" TEXT, ADD COLUMN "media_name" TEXT;
