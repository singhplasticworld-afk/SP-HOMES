CREATE TABLE `sfa_records` (
	`id` text PRIMARY KEY NOT NULL,
	`distributor_id` text NOT NULL,
	`kind` text NOT NULL,
	`payload` text NOT NULL,
	FOREIGN KEY (`distributor_id`) REFERENCES `distributors`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `sfa_revisions` (
	`distributor_id` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	FOREIGN KEY (`distributor_id`) REFERENCES `distributors`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `sfa_salesmen` (
	`id` text PRIMARY KEY NOT NULL,
	`distributor_id` text NOT NULL,
	`username` text NOT NULL,
	`name` text NOT NULL,
	`phone` text NOT NULL,
	`territory` text NOT NULL,
	`salt` text NOT NULL,
	`password_hash` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`distributor_id`) REFERENCES `distributors`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sfa_salesmen_username_unique` ON `sfa_salesmen` (`username`);--> statement-breakpoint
CREATE TABLE `sfa_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`salesman_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`salesman_id`) REFERENCES `sfa_salesmen`(`id`) ON UPDATE no action ON DELETE no action
);
