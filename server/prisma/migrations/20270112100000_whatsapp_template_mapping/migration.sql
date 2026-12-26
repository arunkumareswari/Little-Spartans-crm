-- Saved template values, and why a template cannot be sent. whatsapp_templates already has its grants.
ALTER TABLE "whatsapp_templates" ADD COLUMN "unsupported_reason" TEXT;
ALTER TABLE "whatsapp_templates" ADD COLUMN "params" JSONB;
