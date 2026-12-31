-- Coach codes become employee IDs: COACH-0007 (joined 2026) is LS-EMP-26007. The counter is unchanged.
UPDATE "coaches"
SET "code" = 'LS-EMP-' || to_char("joined_on", 'YY') ||
  CASE WHEN length(ltrim(substr("code", 7), '0')) >= 3 THEN ltrim(substr("code", 7), '0') ELSE lpad(ltrim(substr("code", 7), '0'), 3, '0') END
WHERE "code" ~ '^COACH-[0-9]+$';
