-- Our own name for a WhatsApp number that belongs to no parent or enquiry.
CREATE TABLE "whatsapp_contacts" (
    "phone_e164" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "whatsapp_contacts_pkey" PRIMARY KEY ("phone_e164"),
    CONSTRAINT "whatsapp_contacts_name_ok" CHECK (length(btrim("name")) BETWEEN 1 AND 80)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON "whatsapp_contacts" TO ls_app;
