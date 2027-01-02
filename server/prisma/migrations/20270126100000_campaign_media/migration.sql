-- A campaign can carry a photo, video or PDF for a template with a file header.
ALTER TABLE "whatsapp_campaigns" ADD COLUMN "media_key" TEXT, ADD COLUMN "media_type" TEXT, ADD COLUMN "media_name" TEXT;

-- The wording of this marker changed: a PDF header can now be sent by a campaign too.
UPDATE "whatsapp_templates" SET "unsupported_reason" = 'It carries a PDF: send it from a campaign, or with the Payment receipt automation.'
 WHERE "unsupported_reason" = 'It carries the receipt PDF: only the Payment receipt automation can send it.';
