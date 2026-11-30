CREATE TABLE `import_batches` (
	`workspace_id` text NOT NULL,
	`hash` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`committed_rows` integer NOT NULL,
	PRIMARY KEY(`workspace_id`, `hash`),
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`workspace_id`,`created_by`) REFERENCES `memberships`(`workspace_id`,`user_id`) ON UPDATE no action ON DELETE no action
);

--> statement-breakpoint
CREATE TRIGGER import_batch_actor BEFORE INSERT ON import_batches
WHEN NOT EXISTS (
  SELECT 1 FROM memberships
  WHERE workspace_id = NEW.workspace_id AND user_id = NEW.created_by
    AND status = 'active' AND role IN ('owner', 'editor')
)
BEGIN
  SELECT RAISE(ABORT, 'import requires an active owner or editor');
END;
