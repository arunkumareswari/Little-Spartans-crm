-- The Admin may assign coaches as well as the Super Coach (was Super Coach only, BR-23).
CREATE OR REPLACE FUNCTION coach_assignments_require_super_coach() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "user_roles" WHERE "user_id" = NEW."assigned_by" AND "role" IN ('SUPER_COACH', 'ADMIN')) THEN
    RAISE EXCEPTION 'Only the Admin or a Super Coach can assign coaches';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
