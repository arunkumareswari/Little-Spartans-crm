-- WhatsApp consent in two parts: service messages (demo, class, fee) and marketing (offers, camps).
-- Nobody is opted in here: existing parents keep their service answer, and marketing starts as "no" for everyone.
ALTER TYPE "ConsentPurpose" ADD VALUE 'WHATSAPP_MARKETING';

ALTER TABLE "parents" ADD COLUMN "whatsapp_marketing_opt_in" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "leads"
    ADD COLUMN "whatsapp_consent_at" TIMESTAMPTZ(3),
    ADD COLUMN "whatsapp_marketing_consent_at" TIMESTAMPTZ(3);
