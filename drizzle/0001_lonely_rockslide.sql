CREATE TABLE `distributor_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`window` integer NOT NULL,
	`attempts` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `distributor_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`distributor_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`distributor_id`) REFERENCES `distributors`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `distributors` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`firm` text NOT NULL,
	`contact` text NOT NULL,
	`city` text NOT NULL,
	`salt` text NOT NULL,
	`password_hash` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `distributors_username_unique` ON `distributors` (`username`);