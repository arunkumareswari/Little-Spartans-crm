-- LV-07: approved leave now takes the coach off their classes that have not started.
-- Apply it once to leave approved before this change.
UPDATE coach_assignments a
SET status = 'REMOVED',
    removed_at = now(),
    removed_by = COALESCE(l.admin_actor_id, l.sc_actor_id, a.assigned_by),
    remove_reason = 'Coach on approved leave'
FROM sessions s, coach_leaves l
WHERE a.session_id = s.id
  AND a.status = 'ACTIVE'
  AND s.status = 'SCHEDULED'
  AND s.start_at > now()
  AND l.status = 'APPROVED'
  AND l.coach_id = a.coach_id
  AND s.session_date BETWEEN l.date_from AND l.date_to;
