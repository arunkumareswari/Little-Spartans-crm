-- A photo, video or PDF we sent: where the file is kept, what it is and its name.
ALTER TABLE "whatsapp_messages" ADD COLUMN "media_key" TEXT, ADD COLUMN "media_type" TEXT, ADD COLUMN "media_name" TEXT;
