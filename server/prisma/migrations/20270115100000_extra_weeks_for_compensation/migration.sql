-- A plan's extra weeks are only for compensation (CP-13), so they no longer count as classes of the pack.
-- Packs still open that were sold with them included lose those classes and end that many weeks earlier.
UPDATE "enrolments" e
SET "sessions_total" = p."paid_weeks" * g."sessions_per_week",
    "base_end_date" = e."base_end_date" - p."extra_weeks" * 7,
    "end_date" = e."end_date" - p."extra_weeks" * 7,
    "version" = e."version" + 1,
    "updated_at" = now()
FROM "membership_plans" p, "programs" g
WHERE p."id" = e."plan_id" AND g."id" = e."program_id"
  AND p."extra_weeks" > 0
  AND e."sessions_total" = (p."paid_weeks" + p."extra_weeks") * g."sessions_per_week"
  AND e."status" IN ('ACTIVE', 'PENDING')
  AND e."end_date" - p."extra_weeks" * 7 >= CURRENT_DATE;
