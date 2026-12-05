-- Class Schedule screen: extra classes, their title/venue/notes, and a note per day.
ALTER TYPE "SessionOrigin" ADD VALUE 'EXTRA';

CREATE TABLE "session_details" (
  "session_id" UUID NOT NULL,
  "title" TEXT,
  "venue" TEXT,
  "notes" TEXT,
  CONSTRAINT "session_details_pkey" PRIMARY KEY ("session_id"),
  CONSTRAINT "session_details_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE
);

CREATE TABLE "day_notes" (
  "date" DATE NOT NULL,
  "note" TEXT NOT NULL,
  "updated_by" UUID NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "day_notes_pkey" PRIMARY KEY ("date")
);
