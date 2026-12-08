CREATE TABLE `kept_answers` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `kept_answers_expires_idx` ON `kept_answers` (`expires_at`);
