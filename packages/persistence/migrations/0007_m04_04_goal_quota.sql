CREATE TRIGGER goal_events_active_limit BEFORE INSERT ON goal_events
WHEN NEW.new_state = 'active'
  AND NEW.prior_state IN ('queued', 'paused')
  AND EXISTS (
    SELECT 1 FROM goals WHERE workspace_id = NEW.workspace_id AND id = NEW.goal_id
      AND state = NEW.prior_state AND version + 1 = NEW.version
  )
  AND (SELECT COUNT(*) FROM goals WHERE workspace_id = NEW.workspace_id AND state = 'active') >= 3
BEGIN
  SELECT RAISE(ABORT, 'GOAL_ACTIVE_LIMIT');
END;
