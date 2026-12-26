CREATE TABLE `company_sales_records` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`salesman_id` text,
	`distributor_id` text,
	`date` text NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `company_sales_revision` (
	`id` integer PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `company_sales_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`salesman_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`salesman_id`) REFERENCES `company_salesmen`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `company_salesmen` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`name` text NOT NULL,
	`phone` text NOT NULL,
	`territory` text NOT NULL,
	`salt` text NOT NULL,
	`password_hash` text NOT NULL,
	`status` text NOT NULL,
	`assignments` text NOT NULL,
	`policy` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `company_salesmen_username_unique` ON `company_salesmen` (`username`);