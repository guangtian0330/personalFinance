CREATE TABLE `scenarios` (
	`id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`baseline_snapshot_id` text NOT NULL,
	`changes_json` text NOT NULL,
	`snapshot_json` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `id`),
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`workspace_id`,`created_by`) REFERENCES `memberships`(`workspace_id`,`user_id`) ON UPDATE no action ON DELETE no action
);

--> statement-breakpoint
CREATE TRIGGER scenario_insert_actor
BEFORE INSERT ON scenarios WHEN NOT EXISTS (
  SELECT 1 FROM memberships
  WHERE workspace_id = NEW.workspace_id AND user_id = NEW.created_by
    AND status = 'active' AND role IN ('owner', 'editor')
)
BEGIN
  SELECT RAISE(ABORT, 'scenario creation requires an active owner or editor');
END;
