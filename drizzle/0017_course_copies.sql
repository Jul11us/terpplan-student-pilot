CREATE TABLE `course_copies` (
	`term` text NOT NULL,
	`course_id` text NOT NULL,
	`detail` text NOT NULL,
	`checked_at` text NOT NULL,
	PRIMARY KEY(`term`, `course_id`)
);
