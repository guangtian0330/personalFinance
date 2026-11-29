CREATE TABLE `onboarding_profiles` (
	`workspace_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`progress_json` text NOT NULL,
	`revision` integer NOT NULL,
	PRIMARY KEY(`workspace_id`, `actor_id`),
	FOREIGN KEY (`workspace_id`,`actor_id`) REFERENCES `memberships`(`workspace_id`,`user_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "onboarding_profiles_revision_ck" CHECK("onboarding_profiles"."revision" >= 1)
);
