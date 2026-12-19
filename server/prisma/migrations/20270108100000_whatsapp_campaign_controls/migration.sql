-- WhatsApp campaigns: a late campaign is paused instead of sent, "send again" campaigns, and a per-parent campaign pause.

ALTER TYPE "WhatsappCampaignStatus" ADD VALUE 'PAUSED';

ALTER TABLE "whatsapp_campaigns" ADD COLUMN "paused_reason" TEXT;
ALTER TABLE "whatsapp_campaigns" ADD COLUMN "retarget_of_id" UUID;
ALTER TABLE "whatsapp_campaigns" ADD COLUMN "retarget_target" TEXT;
ALTER TABLE "whatsapp_campaigns" ADD CONSTRAINT "whatsapp_campaigns_retarget_target_ok"
    CHECK ("retarget_target" IS NULL OR "retarget_target" IN ('FAILED', 'NOT_READ', 'NOT_REPLIED'));
ALTER TABLE "whatsapp_campaigns" ADD CONSTRAINT "whatsapp_campaigns_retarget_of_id_fkey"
    FOREIGN KEY ("retarget_of_id") REFERENCES "whatsapp_campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "parents" ADD COLUMN "whatsapp_campaigns_paused_at" TIMESTAMPTZ(3);
ALTER TABLE "parents" ADD COLUMN "whatsapp_campaigns_paused_by" UUID;
