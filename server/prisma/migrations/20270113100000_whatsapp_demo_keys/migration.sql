-- Demo confirmation and demo date change messages. The new enum values are used by the next migration.
ALTER TYPE "WhatsappAutomationKey" ADD VALUE 'DEMO_BOOKED';
ALTER TYPE "WhatsappAutomationKey" ADD VALUE 'DEMO_RESCHEDULED';
ALTER TABLE "whatsapp_messages" ADD COLUMN "lead_id" UUID;
