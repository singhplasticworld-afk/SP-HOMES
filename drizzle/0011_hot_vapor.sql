CREATE TABLE `tally_invoice_connector` (
	`id` integer PRIMARY KEY NOT NULL,
	`company` text NOT NULL,
	`token_hash` text NOT NULL,
	`requested_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tally_invoice_snapshots` (
	`company` text NOT NULL,
	`month` text NOT NULL,
	`through` text NOT NULL,
	`received_at` integer NOT NULL,
	`payload` text NOT NULL,
	PRIMARY KEY(`company`, `month`)
);
