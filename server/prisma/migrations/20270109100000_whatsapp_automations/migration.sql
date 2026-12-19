-- WhatsApp automations: payment receipt, pack activated, fee due reminder, fee overdue alert.

CREATE TYPE "WhatsappAutomationKey" AS ENUM ('PAYMENT_RECEIPT', 'PACK_ACTIVATED', 'FEE_DUE_REMINDER', 'FEE_OVERDUE');

CREATE TABLE "whatsapp_automations" (
    "key" "WhatsappAutomationKey" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "enabled_at" TIMESTAMPTZ(3),
    "template_name" TEXT,
    "template_language" TEXT,
    "params" JSONB NOT NULL DEFAULT '[]',
    "offset_days" INTEGER NOT NULL DEFAULT 3,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "whatsapp_automations_pkey" PRIMARY KEY ("key"),
    CONSTRAINT "whatsapp_automations_offset_ok" CHECK ("offset_days" BETWEEN 0 AND 60),
    CONSTRAINT "whatsapp_automations_enabled_has_template" CHECK (NOT "enabled" OR ("template_name" IS NOT NULL AND "enabled_at" IS NOT NULL))
);
INSERT INTO "whatsapp_automations" ("key", "offset_days") VALUES
    ('PAYMENT_RECEIPT', 0), ('PACK_ACTIVATED', 0), ('FEE_DUE_REMINDER', 3), ('FEE_OVERDUE', 8);

CREATE TABLE "whatsapp_automation_events" (
    "event_id" UUID NOT NULL,
    "handled_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "whatsapp_automation_events_pkey" PRIMARY KEY ("event_id")
);

ALTER TABLE "whatsapp_messages" ADD COLUMN "automation" "WhatsappAutomationKey";
CREATE INDEX "whatsapp_messages_automation_created_at_idx" ON "whatsapp_messages"("automation", "created_at");

GRANT SELECT, UPDATE ON "whatsapp_automations" TO ls_app;
GRANT SELECT, INSERT ON "whatsapp_automation_events" TO ls_app;
