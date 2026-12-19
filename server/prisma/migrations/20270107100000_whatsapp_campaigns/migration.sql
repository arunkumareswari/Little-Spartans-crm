-- WhatsApp phase 2: the template list (synced from Meta) and campaigns.

CREATE TYPE "WhatsappTemplateStatus" AS ENUM ('APPROVED', 'PENDING', 'REJECTED', 'PAUSED', 'DISABLED');
CREATE TYPE "WhatsappCampaignStatus" AS ENUM ('SCHEDULED', 'STARTED', 'CANCELLED');

CREATE TABLE "whatsapp_templates" (
    "id" UUID NOT NULL,
    "meta_id" TEXT,
    "name" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "status" "WhatsappTemplateStatus" NOT NULL,
    "body" TEXT NOT NULL,
    "param_count" INTEGER NOT NULL,
    "rejected_reason" TEXT,
    "synced_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "whatsapp_templates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "whatsapp_templates_param_count_ok" CHECK ("param_count" >= 0)
);
CREATE UNIQUE INDEX "whatsapp_templates_name_language_key" ON "whatsapp_templates"("name", "language");

CREATE TABLE "whatsapp_campaigns" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "audience" JSONB NOT NULL,
    "audience_label" TEXT NOT NULL,
    "template_name" TEXT NOT NULL,
    "template_language" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "status" "WhatsappCampaignStatus" NOT NULL DEFAULT 'SCHEDULED',
    "scheduled_at" TIMESTAMPTZ(3) NOT NULL,
    "started_at" TIMESTAMPTZ(3),
    "recipient_count" INTEGER NOT NULL DEFAULT 0,
    "skipped_count" INTEGER NOT NULL DEFAULT 0,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancelled_by" UUID,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "whatsapp_campaigns_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "whatsapp_campaigns_counts_ok" CHECK ("recipient_count" >= 0 AND "skipped_count" >= 0)
);
CREATE INDEX "whatsapp_campaigns_status_scheduled_at_idx" ON "whatsapp_campaigns"("status", "scheduled_at");
CREATE INDEX "whatsapp_campaigns_created_at_idx" ON "whatsapp_campaigns"("created_at");

ALTER TABLE "whatsapp_messages" ADD COLUMN "campaign_id" UUID;
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "whatsapp_campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "whatsapp_messages_campaign_id_status_idx" ON "whatsapp_messages"("campaign_id", "status");

-- The API role. Sync replaces the template list, so templates may be deleted; campaigns are kept.
GRANT SELECT, INSERT, UPDATE, DELETE ON "whatsapp_templates" TO ls_app;
GRANT SELECT, INSERT, UPDATE ON "whatsapp_campaigns" TO ls_app;
