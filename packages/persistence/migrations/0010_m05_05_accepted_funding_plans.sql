CREATE TABLE `funding_plan_acceptances` (
	`workspace_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`revision` integer NOT NULL,
	`proposal_json` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `plan_id`),
	FOREIGN KEY (`workspace_id`,`plan_id`) REFERENCES `funding_plan_versions`(`workspace_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "funding_plan_positive_revision_ck" CHECK("funding_plan_acceptances"."revision" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `funding_plan_acceptance_revision_uq` ON `funding_plan_acceptances` (`workspace_id`,`revision`);
--> statement-breakpoint
CREATE TRIGGER funding_plan_acceptance_no_update
BEFORE UPDATE ON funding_plan_acceptances
BEGIN
  SELECT RAISE(ABORT, 'accepted funding proposal is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER funding_plan_acceptance_no_delete
BEFORE DELETE ON funding_plan_acceptances
BEGIN
  SELECT RAISE(ABORT, 'accepted funding proposal is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER funding_plan_acceptance_append
BEFORE INSERT ON funding_plan_acceptances
WHEN NEW.revision != 1 + COALESCE((
  SELECT MAX(revision) FROM funding_plan_acceptances WHERE workspace_id = NEW.workspace_id
), 0) OR EXISTS (
  SELECT 1 FROM funding_plan_acceptances WHERE workspace_id = NEW.workspace_id AND plan_id = NEW.plan_id
) OR NOT EXISTS (
  SELECT 1 FROM funding_plan_versions
  WHERE workspace_id = NEW.workspace_id AND id = NEW.plan_id AND accepted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'funding proposal stale or already accepted');
END;
