-- A parent can enquire for more than one child with the same phone number: the rule is now one open lead
-- per phone number AND child name (a repeated enquiry for the same child is still refused or merged).
DROP INDEX "leads_one_open_per_phone";
CREATE UNIQUE INDEX "leads_one_open_per_phone_child"
  ON "leads"("phone_e164", (COALESCE(lower(btrim("child_name")), '')))
  WHERE "stage" IN ('NEW', 'CONTACTED', 'DEMO_REQUESTED', 'DEMO_ATTENDED', 'DEMO_NO_SHOW');
