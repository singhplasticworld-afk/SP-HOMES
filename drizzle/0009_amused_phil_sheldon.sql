CREATE TABLE `bizom_mapping` (
	`kind` text NOT NULL,
	`source_id` text NOT NULL,
	`target_id` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`kind`, `source_id`, `target_id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bizom_mapping_single` ON `bizom_mapping` (`kind`,`source_id`) WHERE kind IN ('distributor','item');