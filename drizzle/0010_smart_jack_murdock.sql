CREATE TABLE `tally_debtor_links` (
	`debtor_id` text PRIMARY KEY NOT NULL,
	`distributor_id` text NOT NULL,
	`linked_at` integer NOT NULL,
	FOREIGN KEY (`debtor_id`) REFERENCES `tally_debtor_master`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`distributor_id`) REFERENCES `distributors`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tally_debtor_links_distributor_id_unique` ON `tally_debtor_links` (`distributor_id`);--> statement-breakpoint
CREATE TABLE `tally_debtor_master` (
	`id` text PRIMARY KEY NOT NULL,
	`company_key` text NOT NULL,
	`ledger_key` text NOT NULL,
	`guid_key` text NOT NULL,
	`payload` text NOT NULL,
	`imported_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tally_debtor_company_ledger` ON `tally_debtor_master` (`company_key`,`ledger_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `tally_debtor_company_guid` ON `tally_debtor_master` (`company_key`,`guid_key`) WHERE guid_key <> '';