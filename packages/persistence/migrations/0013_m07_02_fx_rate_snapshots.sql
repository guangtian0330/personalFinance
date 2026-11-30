CREATE TABLE `fx_rate_snapshots` (
	`workspace_id` text NOT NULL,
	`base_currency` text NOT NULL,
	`quote_currency` text NOT NULL,
	`as_of` text NOT NULL,
	`rate_decimal` text NOT NULL,
	`source` text NOT NULL,
	`actor_id` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `base_currency`, `quote_currency`, `as_of`),
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`workspace_id`,`actor_id`) REFERENCES `memberships`(`workspace_id`,`user_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "fx_rate_currency_ck" CHECK("fx_rate_snapshots"."base_currency" IN ('CAD', 'CNY', 'JPY') AND "fx_rate_snapshots"."quote_currency" IN ('CAD', 'CNY', 'JPY') AND "fx_rate_snapshots"."base_currency" != "fx_rate_snapshots"."quote_currency")
);

--> statement-breakpoint
CREATE TRIGGER fx_rate_insert_guard BEFORE INSERT ON fx_rate_snapshots
BEGIN
  SELECT RAISE(ABORT, 'FX snapshot requires an active owner or editor')
  WHERE NOT EXISTS (
    SELECT 1 FROM memberships
    WHERE workspace_id = NEW.workspace_id AND user_id = NEW.actor_id
      AND status = 'active' AND role IN ('owner', 'editor')
  );
  SELECT RAISE(IGNORE)
  WHERE EXISTS (
    SELECT 1 FROM fx_rate_snapshots
    WHERE workspace_id = NEW.workspace_id AND base_currency = NEW.base_currency
      AND quote_currency = NEW.quote_currency AND as_of = NEW.as_of
  );
END;
--> statement-breakpoint
CREATE TRIGGER fx_rate_no_update BEFORE UPDATE ON fx_rate_snapshots
BEGIN
  SELECT RAISE(ABORT, 'FX snapshot is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER fx_rate_no_delete BEFORE DELETE ON fx_rate_snapshots
BEGIN
  SELECT RAISE(ABORT, 'FX snapshot is immutable');
END;
