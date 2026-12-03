CREATE TABLE `demo_runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`job_id` text NOT NULL,
	`started_by` text NOT NULL,
	`created_at` text NOT NULL
);
