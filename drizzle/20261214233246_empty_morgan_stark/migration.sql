CREATE TABLE `profiles` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`avatar` text NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT "profiles_id_not_null" CHECK("id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE `watch_group_members` (
	`group_id` text NOT NULL,
	`profile_id` text NOT NULL,
	`added_at` text NOT NULL,
	CONSTRAINT `watch_group_members_pk` PRIMARY KEY(`group_id`, `profile_id`),
	CONSTRAINT `fk_watch_group_members_group_id_watch_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `watch_groups`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_watch_group_members_profile_id_profiles_id_fk` FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `watch_groups` (
	`id` text PRIMARY KEY,
	`key` text UNIQUE,
	`name` text NOT NULL,
	`avatar` text NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT "watch_groups_id_not_null" CHECK("id" IS NOT NULL)
);
