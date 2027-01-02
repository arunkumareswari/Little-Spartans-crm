-- When each chat was last opened in the Inbox, for the count of new messages.
CREATE TABLE "whatsapp_chat_reads" (
    "phone_e164" TEXT NOT NULL,
    "read_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "whatsapp_chat_reads_pkey" PRIMARY KEY ("phone_e164")
);
GRANT SELECT, INSERT, UPDATE ON "whatsapp_chat_reads" TO ls_app;
