CREATE TABLE `budget_lines` (
	`workspace_id` text NOT NULL,
	`version_id` text NOT NULL,
	`category_id` text NOT NULL,
	`planned_minor` integer NOT NULL,
	PRIMARY KEY(`workspace_id`, `version_id`, `category_id`),
	FOREIGN KEY (`workspace_id`,`version_id`) REFERENCES `budget_versions`(`workspace_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`workspace_id`,`category_id`) REFERENCES `categories`(`workspace_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "budget_lines_amount_ck" CHECK(typeof("budget_lines"."planned_minor") = 'integer' AND "budget_lines"."planned_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE `budget_versions` (
	`workspace_id` text NOT NULL,
	`id` text NOT NULL,
	`period_type` text NOT NULL,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL,
	`currency` text NOT NULL,
	`version` integer NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`state` text DEFAULT 'draft' NOT NULL,
	`effective_at` text,
	`created_by` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `id`),
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "budget_versions_currency_ck" CHECK("budget_versions"."currency" IN ('CAD', 'CNY', 'JPY')),
	CONSTRAINT "budget_versions_state_ck" CHECK(
      ("budget_versions"."state" = 'draft' AND "budget_versions"."effective_at" IS NULL)
      OR ("budget_versions"."state" IN ('active', 'superseded') AND "budget_versions"."effective_at" IS NOT NULL)
    ),
	CONSTRAINT "budget_versions_numbers_ck" CHECK("budget_versions"."version" >= 1 AND "budget_versions"."revision" >= 1),
	CONSTRAINT "budget_versions_period_ck" CHECK(
      "budget_versions"."period_start" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-01'
      AND "budget_versions"."period_end" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-01'
      AND COALESCE(
        ("budget_versions"."period_type" = 'monthly' AND "budget_versions"."period_end" = date("budget_versions"."period_start", '+1 month'))
        OR ("budget_versions"."period_type" = 'annual' AND substr("budget_versions"."period_start", 6) = '01-01'
          AND "budget_versions"."period_end" = date("budget_versions"."period_start", '+1 year')), 0
      )
    )
);
--> statement-breakpoint
CREATE UNIQUE INDEX `budget_versions_number_uq` ON `budget_versions` (`workspace_id`,`currency`,`period_type`,`period_start`,`period_end`,`version`);--> statement-breakpoint
CREATE UNIQUE INDEX `budget_versions_active_uq` ON `budget_versions` (`workspace_id`,`currency`,`period_type`,`period_start`,`period_end`) WHERE "budget_versions"."state" = 'active';--> statement-breakpoint
CREATE INDEX `budget_versions_workspace_period_idx` ON `budget_versions` (`workspace_id`,`period_start`,`period_end`);
--> statement-breakpoint
CREATE TRIGGER budget_versions_insert_draft BEFORE INSERT ON budget_versions BEGIN
  SELECT RAISE(ABORT, 'new budgets must be drafts') WHERE NEW.state <> 'draft';

  -- REPLACE can bypass delete triggers when recursive triggers are disabled.
  SELECT RAISE(ABORT, 'budget snapshots cannot be replaced') WHERE EXISTS (
    SELECT 1 FROM budget_versions AS existing
    WHERE existing.workspace_id = NEW.workspace_id AND existing.state <> 'draft'
      AND (existing.id = NEW.id OR (
        existing.currency = NEW.currency AND existing.period_type = NEW.period_type
        AND existing.period_start = NEW.period_start AND existing.period_end = NEW.period_end
        AND existing.version = NEW.version
      ))
  );
END;
--> statement-breakpoint
CREATE TRIGGER budget_versions_transition BEFORE UPDATE ON budget_versions BEGIN
  SELECT RAISE(ABORT, 'budget version identity cannot change')
  WHERE OLD.workspace_id IS NOT NEW.workspace_id OR OLD.id IS NOT NEW.id
    OR OLD.currency IS NOT NEW.currency OR OLD.period_type IS NOT NEW.period_type
    OR OLD.period_start IS NOT NEW.period_start OR OLD.period_end IS NOT NEW.period_end
    OR OLD.version IS NOT NEW.version OR OLD.created_by IS NOT NEW.created_by;

  SELECT RAISE(ABORT, 'invalid budget version transition')
  WHERE NOT (
    (OLD.state = 'draft' AND NEW.state IN ('draft', 'active') AND NEW.revision = OLD.revision + 1)
    OR (OLD.state = 'active' AND NEW.state = 'superseded'
      AND OLD.effective_at IS NEW.effective_at AND OLD.revision = NEW.revision)
  );

  SELECT RAISE(ABORT, 'budget activation requires current expense categories')
  WHERE NEW.state = 'active' AND EXISTS (
    SELECT 1 FROM budget_lines AS line
    JOIN categories AS category ON category.workspace_id = line.workspace_id
      AND category.id = line.category_id
    WHERE line.workspace_id = OLD.workspace_id AND line.version_id = OLD.id
      AND category.archived_at IS NOT NULL
  );

  UPDATE budget_versions SET state = 'superseded'
    WHERE OLD.state = 'draft' AND NEW.state = 'active' AND state = 'active'
      AND workspace_id = NEW.workspace_id AND currency = NEW.currency
      AND period_type = NEW.period_type AND period_start = NEW.period_start
      AND period_end = NEW.period_end AND version < NEW.version;
END;
--> statement-breakpoint
CREATE TRIGGER budget_versions_preserve_history BEFORE DELETE ON budget_versions
WHEN OLD.state <> 'draft' BEGIN
  SELECT RAISE(ABORT, 'budget snapshots cannot be deleted');
END;
--> statement-breakpoint
CREATE TRIGGER budget_lines_insert_draft BEFORE INSERT ON budget_lines BEGIN
  SELECT RAISE(ABORT, 'budget lines require a draft and an active expense category')
  WHERE NOT EXISTS (
    SELECT 1 FROM budget_versions AS budget
    JOIN categories AS category ON category.workspace_id = NEW.workspace_id
      AND category.id = NEW.category_id AND category.flow_type = 'expense'
      AND category.archived_at IS NULL
    WHERE budget.workspace_id = NEW.workspace_id AND budget.id = NEW.version_id
      AND budget.state = 'draft'
  );
END;
--> statement-breakpoint
CREATE TRIGGER budget_lines_replace_only BEFORE UPDATE ON budget_lines BEGIN
  SELECT RAISE(ABORT, 'budget draft lines must be replaced atomically');
END;
--> statement-breakpoint
CREATE TRIGGER budget_lines_delete_draft BEFORE DELETE ON budget_lines
WHEN NOT EXISTS (
  SELECT 1 FROM budget_versions
  WHERE workspace_id = OLD.workspace_id AND id = OLD.version_id AND state = 'draft'
) BEGIN
  SELECT RAISE(ABORT, 'budget snapshot lines cannot be deleted');
END;
