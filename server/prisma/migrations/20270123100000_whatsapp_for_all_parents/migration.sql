-- Fee and class messages on WhatsApp now go to every parent (the academy's decision, 31 Dec 2026: no tick box).
-- A parent whose consent was withdrawn stays off. Offers (marketing) are not touched.
UPDATE parents p SET whatsapp_opt_in = true
 WHERE p.whatsapp_opt_in = false
   AND NOT EXISTS (SELECT 1 FROM consents c WHERE c.parent_id = p.id AND c.purpose = 'WHATSAPP_UTILITY' AND c.withdrawn_at IS NOT NULL);

UPDATE leads SET whatsapp_consent_at = created_at WHERE whatsapp_consent_at IS NULL;
