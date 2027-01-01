-- What each coach has been sent for their calendar: one row per weekly class (coach, batch, weekday, time).
-- The invite is sent again, under the same UID, only when the dates or the place change.

-- CreateTable
CREATE TABLE "coach_calendar_events" (
    "id" UUID NOT NULL,
    "coach_id" UUID NOT NULL,
    "series_key" TEXT NOT NULL,
    "uid" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    "dates" TEXT[] NOT NULL,
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "cancelled" BOOLEAN NOT NULL DEFAULT false,
    "sent_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coach_calendar_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "coach_calendar_events_coach_id_series_key_key" ON "coach_calendar_events"("coach_id", "series_key");

-- AddForeignKey
ALTER TABLE "coach_calendar_events" ADD CONSTRAINT "coach_calendar_events_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "coaches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

GRANT SELECT, INSERT, UPDATE ON "coach_calendar_events" TO ls_app;
