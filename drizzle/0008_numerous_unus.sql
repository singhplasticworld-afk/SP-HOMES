CREATE TABLE `bizom_history` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`date` text NOT NULL,
	`outlet_id` text NOT NULL,
	`ref_id` text NOT NULL,
	`sku_code` text NOT NULL,
	`quantity` integer NOT NULL,
	`search_text` text NOT NULL,
	`payload` text NOT NULL
);
