CREATE TABLE `funding_plan_versions` (
	`id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`algorithm_id` text NOT NULL,
	`algorithm_version` text NOT NULL,
	`input_hash` text NOT NULL,
	`input_snapshot_json` text NOT NULL,
	`policy_json` text NOT NULL,
	`provenance_json` text NOT NULL,
	`created_at` text NOT NULL,
	`accepted_at` text,
	`accepted_by` text,
	PRIMARY KEY(`workspace_id`, `id`),
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`workspace_id`,`accepted_by`) REFERENCES `memberships`(`workspace_id`,`user_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "funding_plan_acceptance_ck" CHECK(("funding_plan_versions"."accepted_at" IS NULL) = ("funding_plan_versions"."accepted_by" IS NULL)),
	CONSTRAINT "funding_plan_hash_ck" CHECK(length("funding_plan_versions"."input_hash") = 64 AND "funding_plan_versions"."input_hash" NOT GLOB '*[^0-9a-f]*')
);

--> statement-breakpoint
CREATE TRIGGER funding_plan_accepted_no_update
BEFORE UPDATE ON funding_plan_versions
WHEN OLD.accepted_at IS NOT NULL OR EXISTS (
  SELECT 1 FROM funding_plan_versions
  WHERE workspace_id = NEW.workspace_id AND id = NEW.id AND accepted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'accepted funding plan is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER funding_plan_accepted_no_delete
BEFORE DELETE ON funding_plan_versions WHEN OLD.accepted_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'accepted funding plan is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER funding_plan_accepted_no_replace
BEFORE INSERT ON funding_plan_versions
WHEN EXISTS (
  SELECT 1 FROM funding_plan_versions
  WHERE workspace_id = NEW.workspace_id AND id = NEW.id AND accepted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'accepted funding plan is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER funding_plan_accept_insert_actor
BEFORE INSERT ON funding_plan_versions
WHEN NEW.accepted_at IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM memberships
  WHERE workspace_id = NEW.workspace_id AND user_id = NEW.accepted_by
    AND status = 'active' AND role IN ('owner', 'editor')
)
BEGIN
  SELECT RAISE(ABORT, 'funding plan acceptance requires an active owner or editor');
END;
--> statement-breakpoint
CREATE TRIGGER funding_plan_accept_update_actor
BEFORE UPDATE ON funding_plan_versions
WHEN NEW.accepted_at IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM memberships
  WHERE workspace_id = NEW.workspace_id AND user_id = NEW.accepted_by
    AND status = 'active' AND role IN ('owner', 'editor')
)
BEGIN
  SELECT RAISE(ABORT, 'funding plan acceptance requires an active owner or editor');
END;
