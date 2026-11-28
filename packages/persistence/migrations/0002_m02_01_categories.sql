CREATE TABLE `categories` (
	`workspace_id` text NOT NULL,
	`id` text NOT NULL,
	`parent_id` text,
	`flow_type` text NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`archived_at` text,
	PRIMARY KEY(`workspace_id`, `id`),
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`workspace_id`,`parent_id`) REFERENCES `categories`(`workspace_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "categories_flow_ck" CHECK("categories"."flow_type" IN ('income', 'expense'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categories_workspace_flow_slug_uq` ON `categories` (`workspace_id`,`flow_type`,`slug`);
--> statement-breakpoint
ALTER TABLE `postings` ADD `category_id` text;
--> statement-breakpoint
CREATE TRIGGER categories_validate_insert AFTER INSERT ON categories BEGIN
  SELECT RAISE(ABORT, 'invalid category parent')
    WHERE NEW.parent_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM categories AS parent
      WHERE parent.workspace_id = NEW.workspace_id AND parent.id = NEW.parent_id
        AND parent.flow_type = NEW.flow_type AND parent.archived_at IS NULL
    );
  SELECT RAISE(ABORT, 'invalid category hierarchy') WHERE NEW.parent_id IS NOT NULL AND NOT EXISTS (
    WITH RECURSIVE ancestors(id, parent_id, depth) AS (
      SELECT NEW.id, NEW.parent_id, 1
      UNION ALL
      SELECT parent.id, parent.parent_id, ancestors.depth + 1
      FROM ancestors JOIN categories AS parent ON parent.id = ancestors.parent_id
        AND parent.workspace_id = NEW.workspace_id WHERE ancestors.depth < 3
    )
    SELECT 1 FROM ancestors WHERE parent_id IS NULL
  );
END;
--> statement-breakpoint
CREATE TRIGGER categories_validate_parent AFTER UPDATE OF parent_id ON categories
WHEN NEW.parent_id IS NOT OLD.parent_id BEGIN
  SELECT RAISE(ABORT, 'invalid category parent')
    WHERE NEW.parent_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM categories AS parent
      WHERE parent.workspace_id = NEW.workspace_id AND parent.id = NEW.parent_id
        AND parent.flow_type = NEW.flow_type AND parent.archived_at IS NULL
    );
  SELECT RAISE(ABORT, 'invalid category hierarchy') WHERE (
    WITH RECURSIVE tree(id, depth) AS (
      SELECT id, 1 FROM categories WHERE workspace_id = NEW.workspace_id AND parent_id IS NULL
      UNION ALL
      SELECT child.id, tree.depth + 1 FROM tree JOIN categories AS child
        ON child.workspace_id = NEW.workspace_id AND child.parent_id = tree.id
      WHERE tree.depth < 3
    )
    SELECT count(*) FROM tree
  ) <> (SELECT count(*) FROM categories WHERE workspace_id = NEW.workspace_id);
END;
--> statement-breakpoint
CREATE TRIGGER categories_preserve_identity BEFORE UPDATE OF workspace_id, id, flow_type ON categories
WHEN NEW.workspace_id IS NOT OLD.workspace_id OR NEW.id IS NOT OLD.id OR NEW.flow_type IS NOT OLD.flow_type
BEGIN
  SELECT RAISE(ABORT, 'category identity cannot change');
END;
--> statement-breakpoint
CREATE TRIGGER categories_archive_only BEFORE DELETE ON categories BEGIN
  SELECT RAISE(ABORT, 'categories must be archived');
END;
--> statement-breakpoint
CREATE TRIGGER postings_validate_category BEFORE INSERT ON postings WHEN NEW.category_id IS NOT NULL BEGIN
  SELECT RAISE(ABORT, 'invalid posting category') WHERE NOT EXISTS (
    SELECT 1 FROM categories JOIN accounts ON accounts.workspace_id = NEW.workspace_id
      AND accounts.id = NEW.account_id AND accounts.account_kind = categories.flow_type
    WHERE categories.workspace_id = NEW.workspace_id AND categories.id = NEW.category_id
      AND categories.archived_at IS NULL
  );
END;
--> statement-breakpoint
CREATE TRIGGER postings_preserve_category BEFORE UPDATE OF category_id ON postings
WHEN NEW.category_id IS NOT OLD.category_id BEGIN
  SELECT RAISE(ABORT, 'posted category cannot change');
END;
