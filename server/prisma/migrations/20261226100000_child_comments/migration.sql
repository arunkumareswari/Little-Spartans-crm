-- Internal staff comments on a kid's profile. Append only: the app may add and read, never change or remove.
CREATE TABLE "child_comments" (
  "id" UUID NOT NULL,
  "child_id" UUID NOT NULL,
  "author_id" UUID NOT NULL,
  "author_name" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "child_comments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "child_comments_child_id_created_at_idx" ON "child_comments"("child_id", "created_at");
ALTER TABLE "child_comments" ADD CONSTRAINT "child_comments_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
GRANT SELECT, INSERT ON "child_comments" TO ls_app;
