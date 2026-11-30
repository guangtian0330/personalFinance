CREATE TABLE `retirement_transitions` (
	`workspace_id` text NOT NULL,
	`budget_id` text NOT NULL,
	`snapshot_json` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `budget_id`),
	FOREIGN KEY (`workspace_id`,`budget_id`) REFERENCES `budget_versions`(`workspace_id`,`id`) ON UPDATE no action ON DELETE no action
);

--> statement-breakpoint
CREATE TRIGGER retirement_transition_no_update BEFORE UPDATE ON retirement_transitions
BEGIN
  SELECT RAISE(ABORT, 'accepted retirement transition is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER retirement_transition_no_delete BEFORE DELETE ON retirement_transitions
BEGIN
  SELECT RAISE(ABORT, 'accepted retirement transition is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER retirement_transition_no_replace BEFORE INSERT ON retirement_transitions
WHEN EXISTS (
  SELECT 1 FROM retirement_transitions
  WHERE workspace_id = NEW.workspace_id AND budget_id = NEW.budget_id
)
BEGIN
  SELECT RAISE(ABORT, 'accepted retirement transition is immutable');
END;
