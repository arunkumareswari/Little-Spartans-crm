-- WhatsApp (Module 7): the academy's one WhatsApp Business number and every message both ways.

CREATE TYPE "WhatsappConnectionStatus" AS ENUM ('NOT_CONNECTED', 'CONNECTED', 'ERROR');
CREATE TYPE "WhatsappDirection" AS ENUM ('OUTBOUND', 'INBOUND');
CREATE TYPE "WhatsappMessageKind" AS ENUM ('TEMPLATE', 'TEXT');
CREATE TYPE "WhatsappMessageStatus" AS ENUM ('QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'RECEIVED');

CREATE TABLE "whatsapp_connection" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "phone_number_id" TEXT,
    "waba_id" TEXT,
    "access_token_enc" BYTEA,
    "app_secret_enc" BYTEA,
    "verify_token" TEXT NOT NULL,
    "display_phone" TEXT,
    "verified_name" TEXT,
    "quality_rating" TEXT,
    "status" "WhatsappConnectionStatus" NOT NULL DEFAULT 'NOT_CONNECTED',
    "last_checked_at" TIMESTAMPTZ(3),
    "last_error" TEXT,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "whatsapp_connection_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "whatsapp_connection_single_row" CHECK ("id" = 1)
);

CREATE TABLE "whatsapp_messages" (
    "id" UUID NOT NULL,
    "direction" "WhatsappDirection" NOT NULL,
    "phone_e164" TEXT NOT NULL,
    "parent_id" UUID,
    "kind" "WhatsappMessageKind" NOT NULL,
    "template_name" TEXT,
    "template_language" TEXT,
    "params" JSONB,
    "body" TEXT,
    "status" "WhatsappMessageStatus" NOT NULL,
    "wa_message_id" TEXT,
    "dedupe_key" TEXT,
    "error_code" TEXT,
    "error_text" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "read_at" TIMESTAMPTZ(3),
    "failed_at" TIMESTAMPTZ(3),
    CONSTRAINT "whatsapp_messages_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "whatsapp_messages_template_has_name" CHECK ("kind" <> 'TEMPLATE' OR "template_name" IS NOT NULL),
    CONSTRAINT "whatsapp_messages_attempts_ok" CHECK ("attempts" >= 0)
);

CREATE UNIQUE INDEX "whatsapp_messages_wa_message_id_key" ON "whatsapp_messages"("wa_message_id");
CREATE UNIQUE INDEX "whatsapp_messages_dedupe_key_key" ON "whatsapp_messages"("dedupe_key");
CREATE INDEX "whatsapp_messages_status_next_attempt_at_idx" ON "whatsapp_messages"("status", "next_attempt_at");
CREATE INDEX "whatsapp_messages_phone_e164_created_at_idx" ON "whatsapp_messages"("phone_e164", "created_at");
CREATE INDEX "whatsapp_messages_parent_id_created_at_idx" ON "whatsapp_messages"("parent_id", "created_at");

ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "parents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The app role: the connection row is created, read and updated (disconnect clears it); messages are never deleted.
GRANT SELECT, INSERT, UPDATE ON "whatsapp_connection" TO ls_app;
GRANT SELECT, INSERT, UPDATE ON "whatsapp_messages" TO ls_app;
