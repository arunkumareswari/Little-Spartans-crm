-- R2-02 (least privilege): the API connects as `ls_app`, not as the owner/superuser.
-- The owner role (POSTGRES_USER) keeps owning every table and runs migrations, the seed and backups.
-- No password here: infra/db-roles.sh sets it from LS_APP_DB_PASSWORD at deploy time (tests: test/global-setup.ts).
-- The same plan is checked by server/test/db-privileges.int.test.ts; a new table needs a GRANT in its own migration.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ls_app') THEN
    CREATE ROLE ls_app LOGIN;
  END IF;
END
$$;
ALTER ROLE ls_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION;

-- Schema: use it, never create in it.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO ls_app;

-- Start from nothing, then grant exactly the plan.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ls_app;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM ls_app;

-- Append-only audit log: write and read, never change or remove (the trigger stays as a second layer).
GRANT SELECT, INSERT ON "audit_logs" TO ls_app;

-- Written only by the seed (owner).
GRANT SELECT ON "role_permissions" TO ls_app;

-- Insert-only in the code today.
GRANT SELECT, INSERT ON "legal_documents", "lead_activities", "domain_events", "child_observation_scores" TO ls_app;

-- Roles change by delete + insert; never updated.
GRANT SELECT, INSERT, DELETE ON "user_roles" TO ls_app;

-- Rows the code deletes (logout and cleanup job, session regeneration, cleared notes, waitlist,
-- guardian unlink, stock rows, replaced evaluation scores).
GRANT SELECT, INSERT, UPDATE, DELETE ON "auth_sessions", "auth_tokens", "sessions", "day_notes", "batch_waitlist", "guardianships", "center_equipment", "child_evaluation_scores" TO ls_app;

-- Created and updated, never deleted (soft delete or status). UPDATE also covers SELECT ... FOR UPDATE row locks.
GRANT SELECT, INSERT, UPDATE ON "users", "centers", "programs", "batches", "coach_assignments", "session_details", "app_settings", "compensation_slots", "compensation_slot_bookings", "compensation_credits", "compensation_bookings", "holidays", "parents", "children", "consents", "enrolments", "id_sequences", "leads", "demo_bookings", "coaches", "coach_sensitive", "equipment_items", "equipment_requests", "attendance", "coach_leaves", "coach_attendance", "coach_ratings", "evaluation_skills", "child_evaluations", "badges", "milestones", "child_badge_progress", "child_achievements", "development_dimensions", "observation_points", "child_observations", "document_acceptances", "coach_issues" TO ls_app;

-- Tables and sequences created by later migrations (run as the owner) give nobody anything by default:
-- each migration that adds a table grants ls_app explicitly.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM ls_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM ls_app;
