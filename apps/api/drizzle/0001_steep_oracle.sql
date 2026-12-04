CREATE TABLE `ai_calls` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task` text NOT NULL,
	`model` text NOT NULL,
	`prompt_version` text NOT NULL,
	`rule_set_version` text,
	`input` text NOT NULL,
	`output` text,
	`ok` integer NOT NULL,
	`error` text,
	`created_at` text NOT NULL
);
