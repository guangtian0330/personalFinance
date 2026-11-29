CREATE TABLE `goal_components` (
	`workspace_id` text NOT NULL,
	`goal_id` text NOT NULL,
	`id` text NOT NULL,
	`title` text NOT NULL,
	`amount_minor` integer NOT NULL,
	PRIMARY KEY(`workspace_id`, `goal_id`, `id`),
	FOREIGN KEY (`workspace_id`,`goal_id`) REFERENCES `goals`(`workspace_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "goal_components_amount_ck" CHECK(typeof("goal_components"."amount_minor") = 'integer' AND "goal_components"."amount_minor" > 0)
);
--> statement-breakpoint
CREATE TABLE `goal_events` (
	`workspace_id` text NOT NULL,
	`goal_id` text NOT NULL,
	`version` integer NOT NULL,
	`actor_id` text NOT NULL,
	`prior_state` text,
	`new_state` text NOT NULL,
	`rationale` text NOT NULL,
	`at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `goal_id`, `version`),
	FOREIGN KEY (`workspace_id`,`goal_id`) REFERENCES `goals`(`workspace_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`workspace_id`,`actor_id`) REFERENCES `memberships`(`workspace_id`,`user_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `goals` (
	`workspace_id` text NOT NULL,
	`id` text NOT NULL,
	`title` text NOT NULL,
	`goal_type` text NOT NULL,
	`currency` text NOT NULL,
	`target_minor` integer NOT NULL,
	`deadline` text,
	`state` text DEFAULT 'draft' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`workspace_id`, `id`),
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "goals_type_ck" CHECK("goals"."goal_type" IN ('simple', 'composite')),
	CONSTRAINT "goals_currency_ck" CHECK("goals"."currency" IN ('CAD', 'CNY', 'JPY')),
	CONSTRAINT "goals_target_ck" CHECK(typeof("goals"."target_minor") = 'integer' AND "goals"."target_minor" > 0)
);
--> statement-breakpoint
CREATE INDEX `goals_workspace_state_idx` ON `goals` (`workspace_id`,`state`);
--> statement-breakpoint
CREATE TRIGGER goals_initial_state BEFORE INSERT ON goals
WHEN NEW.state <> 'draft' OR NEW.version <> 1 OR EXISTS (
  SELECT 1 FROM goals WHERE workspace_id = NEW.workspace_id AND id = NEW.id
) BEGIN
  SELECT RAISE(ABORT, 'goal must be new and drafted');
END;
--> statement-breakpoint
CREATE TRIGGER goals_require_event BEFORE UPDATE ON goals
WHEN NEW.workspace_id <> OLD.workspace_id OR NEW.id <> OLD.id OR NEW.title <> OLD.title
  OR NEW.goal_type <> OLD.goal_type OR NEW.currency <> OLD.currency
  OR NEW.target_minor <> OLD.target_minor OR NEW.deadline IS NOT OLD.deadline
  OR NEW.version <> OLD.version + 1 OR NOT EXISTS (
    SELECT 1 FROM goal_events WHERE workspace_id = OLD.workspace_id AND goal_id = OLD.id
      AND version = NEW.version AND prior_state = OLD.state AND new_state = NEW.state
  )
BEGIN SELECT RAISE(ABORT, 'goal update requires a lifecycle event'); END;
--> statement-breakpoint
CREATE TRIGGER goals_retain_history BEFORE DELETE ON goals
BEGIN SELECT RAISE(ABORT, 'retain goal history'); END;
--> statement-breakpoint
CREATE TRIGGER goal_components_initial_only BEFORE INSERT ON goal_components
WHEN NOT EXISTS (
  SELECT 1 FROM goals WHERE workspace_id = NEW.workspace_id AND id = NEW.goal_id AND goal_type = 'composite'
) OR EXISTS (
  SELECT 1 FROM goal_events WHERE workspace_id = NEW.workspace_id AND goal_id = NEW.goal_id
) BEGIN SELECT RAISE(ABORT, 'components are created with the goal'); END;
--> statement-breakpoint
CREATE TRIGGER goal_components_no_update BEFORE UPDATE ON goal_components
BEGIN SELECT RAISE(ABORT, 'retain goal components'); END;
--> statement-breakpoint
CREATE TRIGGER goal_components_no_delete BEFORE DELETE ON goal_components
BEGIN SELECT RAISE(ABORT, 'retain goal components'); END;
--> statement-breakpoint
CREATE TRIGGER goal_events_validate BEFORE INSERT ON goal_events
BEGIN
  SELECT RAISE(ABORT, 'existing goal event cannot be replaced') WHERE EXISTS (
    SELECT 1 FROM goal_events WHERE workspace_id = NEW.workspace_id
      AND goal_id = NEW.goal_id AND version = NEW.version
  );
  SELECT RAISE(ABORT, 'invalid goal actor') WHERE NOT EXISTS (
    SELECT 1 FROM memberships WHERE workspace_id = NEW.workspace_id
      AND user_id = NEW.actor_id AND status = 'active' AND role IN ('owner', 'editor')
  );
  SELECT RAISE(ABORT, 'invalid goal state or version') WHERE NOT EXISTS (
    SELECT 1 FROM goals AS goal WHERE goal.workspace_id = NEW.workspace_id AND goal.id = NEW.goal_id
      AND (
        (NEW.prior_state IS NULL AND NEW.new_state = 'draft' AND NEW.version = 1
          AND goal.state = 'draft' AND goal.version = 1
          AND (goal.goal_type = 'simple' OR goal.target_minor = (
            SELECT SUM(amount_minor) FROM goal_components
              WHERE workspace_id = goal.workspace_id AND goal_id = goal.id
          )))
        OR (
          goal.version + 1 = NEW.version AND goal.state = NEW.prior_state
          AND EXISTS (SELECT 1 FROM goal_events WHERE workspace_id = goal.workspace_id
            AND goal_id = goal.id AND version = goal.version AND new_state = goal.state)
          AND CASE NEW.prior_state
            WHEN 'draft' THEN NEW.new_state IN ('queued','cancelled')
            WHEN 'queued' THEN NEW.new_state IN ('active','cancelled')
            WHEN 'active' THEN NEW.new_state IN ('paused','funded','cancelled')
            WHEN 'paused' THEN NEW.new_state IN ('active','funded','cancelled')
            WHEN 'funded' THEN NEW.new_state = 'executing'
            WHEN 'executing' THEN NEW.new_state = 'completed'
            ELSE 0
          END
        )
      )
  );
END;
--> statement-breakpoint
CREATE TRIGGER goal_events_project AFTER INSERT ON goal_events
WHEN NEW.prior_state IS NOT NULL
BEGIN
  UPDATE goals SET state = NEW.new_state, version = NEW.version
  WHERE workspace_id = NEW.workspace_id AND id = NEW.goal_id;
END;
--> statement-breakpoint
CREATE TRIGGER goal_events_no_update BEFORE UPDATE ON goal_events
BEGIN SELECT RAISE(ABORT, 'goal events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER goal_events_no_delete BEFORE DELETE ON goal_events
BEGIN SELECT RAISE(ABORT, 'goal events are append-only'); END;
