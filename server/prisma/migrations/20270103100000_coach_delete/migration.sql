-- A coach added by mistake (with no classes, attendance or other records) can be deleted for good by the
-- Admin or the Super Coach. The API role may delete coaches and their logins; every table that keeps a
-- coach's history still refuses the delete through its foreign key.
GRANT DELETE ON "coaches" TO ls_app;
GRANT DELETE ON "users" TO ls_app;
