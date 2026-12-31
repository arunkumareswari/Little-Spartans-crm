-- A kid added by mistake can be deleted. Payments and attendance still cannot be removed (no DELETE on them, and
-- their foreign keys stop the delete), so a kid with that history stays.
GRANT DELETE ON "children", "enrolments", "consents", "child_comments", "parents" TO ls_app;
