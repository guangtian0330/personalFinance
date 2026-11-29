CREATE TABLE `allocation_events` (
	`workspace_id` text NOT NULL,
	`event_group_id` text NOT NULL,
	`ordinal` integer NOT NULL,
	`source_account_id` text NOT NULL,
	`goal_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`action` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `event_group_id`, `ordinal`),
	FOREIGN KEY (`workspace_id`,`source_account_id`,`currency`) REFERENCES `accounts`(`workspace_id`,`id`,`currency`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`workspace_id`,`goal_id`) REFERENCES `goals`(`workspace_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`workspace_id`,`actor_id`) REFERENCES `memberships`(`workspace_id`,`user_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "allocation_event_amount_ck" CHECK(typeof("allocation_events"."amount_minor") = 'integer' AND "allocation_events"."amount_minor" > 0),
	CONSTRAINT "allocation_event_action_ck" CHECK("allocation_events"."action" IN ('reserve', 'release') AND "allocation_events"."ordinal" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `allocation_events_workspace_account_idx` ON `allocation_events` (`workspace_id`,`source_account_id`);
--> statement-breakpoint
CREATE TRIGGER allocation_events_validate BEFORE INSERT ON allocation_events
BEGIN
  SELECT RAISE(ABORT, 'reservation event already exists') WHERE EXISTS (
    SELECT 1 FROM allocation_events WHERE workspace_id = NEW.workspace_id
      AND event_group_id = NEW.event_group_id AND ordinal = NEW.ordinal
  );
  SELECT RAISE(ABORT, 'reservation actor is ineligible') WHERE NOT EXISTS (
    SELECT 1 FROM memberships WHERE workspace_id = NEW.workspace_id
      AND user_id = NEW.actor_id AND status = 'active' AND role IN ('owner', 'editor')
  );
  SELECT RAISE(ABORT, 'reservation goal or currency is ineligible') WHERE NOT EXISTS (
    SELECT 1 FROM goals WHERE workspace_id = NEW.workspace_id AND id = NEW.goal_id
      AND currency = NEW.currency AND (NEW.action = 'release' OR state = 'active')
  );
  SELECT RAISE(ABORT, 'reservation account is ineligible') WHERE NEW.action = 'reserve' AND NOT EXISTS (
    SELECT 1 FROM accounts WHERE workspace_id = NEW.workspace_id AND id = NEW.source_account_id
      AND currency = NEW.currency AND account_kind = 'asset'
      AND liquidity_class = 'liquid' AND archived_at IS NULL
  );
  SELECT RAISE(ABORT, 'invalid reassignment pair') WHERE NEW.ordinal = 1 AND (
    NEW.action <> 'reserve' OR NOT EXISTS (
      SELECT 1 FROM allocation_events WHERE workspace_id = NEW.workspace_id
        AND event_group_id = NEW.event_group_id AND ordinal = 0 AND action = 'release'
        AND source_account_id = NEW.source_account_id AND goal_id <> NEW.goal_id
        AND actor_id = NEW.actor_id AND amount_minor = NEW.amount_minor
        AND currency = NEW.currency AND at = NEW.at
    )
  );

  -- Aggregate high and low base-10 digits independently to preserve exact
  -- int64 amounts even when individual running totals would overflow.
  SELECT RAISE(ABORT, 'insufficient allocatable funds') WHERE NEW.action = 'reserve' AND (
    WITH movements(value) AS (
      SELECT CASE side WHEN 'debit' THEN amount_minor ELSE -amount_minor END FROM postings
        WHERE workspace_id = NEW.workspace_id AND account_id = NEW.source_account_id AND currency = NEW.currency
      UNION ALL
      SELECT CASE action WHEN 'reserve' THEN -amount_minor ELSE amount_minor END FROM allocation_events
        WHERE workspace_id = NEW.workspace_id AND source_account_id = NEW.source_account_id AND currency = NEW.currency
      UNION ALL SELECT -NEW.amount_minor
    ), digits(hi, lo) AS (
      SELECT SUM(value / 1000000000), SUM(value % 1000000000) FROM movements
    )
    SELECT hi + lo / 1000000000 < 0
      OR (hi + lo / 1000000000 = 0 AND lo % 1000000000 < 0)
    FROM digits
  );
  SELECT RAISE(ABORT, 'release exceeds goal reservation') WHERE NEW.action = 'release' AND (
    WITH movements(value) AS (
      SELECT CASE action WHEN 'reserve' THEN amount_minor ELSE -amount_minor END FROM allocation_events
        WHERE workspace_id = NEW.workspace_id AND source_account_id = NEW.source_account_id
          AND goal_id = NEW.goal_id AND currency = NEW.currency
      UNION ALL SELECT -NEW.amount_minor
    ), digits(hi, lo) AS (
      SELECT SUM(value / 1000000000), SUM(value % 1000000000) FROM movements
    )
    SELECT hi + lo / 1000000000 < 0
      OR (hi + lo / 1000000000 = 0 AND lo % 1000000000 < 0)
    FROM digits
  );
END;
--> statement-breakpoint
CREATE TRIGGER allocation_events_no_update BEFORE UPDATE ON allocation_events
BEGIN SELECT RAISE(ABORT, 'reservation events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER allocation_events_no_delete BEFORE DELETE ON allocation_events
BEGIN SELECT RAISE(ABORT, 'reservation events are append-only'); END;
