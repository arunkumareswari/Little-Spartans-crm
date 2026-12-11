-- Coach profile photo: the key of the file in the file store. Table grants for ls_app already cover the new column.
ALTER TABLE "coaches" ADD COLUMN "photo_key" TEXT;
