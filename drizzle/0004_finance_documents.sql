CREATE TABLE `advances` (
	`id` text PRIMARY KEY NOT NULL,
	`ref` text NOT NULL,
	`employee_id` text NOT NULL,
	`master_id` text,
	`purpose` text NOT NULL,
	`amount_vnd` integer NOT NULL,
	`deadline` text,
	`status` text DEFAULT 'SUBMITTED' NOT NULL,
	`status_note` text,
	`approved_by_id` text,
	`issued_on` text,
	`issue_method` text,
	`issue_reference` text,
	`refunded_vnd` integer DEFAULT 0 NOT NULL,
	`extra_paid_vnd` integer DEFAULT 0 NOT NULL,
	`settled_on` text,
	`created_by_id` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer,
	FOREIGN KEY (`employee_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`master_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `advances_ref_unique` ON `advances` (`ref`);--> statement-breakpoint
CREATE TABLE `expense_allocations` (
	`id` text PRIMARY KEY NOT NULL,
	`expense_id` text NOT NULL,
	`master_id` text NOT NULL,
	`service_job_id` text,
	`amount_vnd` integer NOT NULL,
	FOREIGN KEY (`expense_id`) REFERENCES `expenses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`master_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`service_job_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `alloc_expense_idx` ON `expense_allocations` (`expense_id`);--> statement-breakpoint
CREATE INDEX `alloc_master_idx` ON `expense_allocations` (`master_id`);--> statement-breakpoint
CREATE TABLE `expense_files` (
	`id` text PRIMARY KEY NOT NULL,
	`expense_id` text NOT NULL,
	`file_name` text NOT NULL,
	`mime` text,
	`size` integer NOT NULL,
	`sha256` text NOT NULL,
	`uploaded_by_id` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`expense_id`) REFERENCES `expenses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`uploaded_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `expense_file_hash_idx` ON `expense_files` (`sha256`);--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` text PRIMARY KEY NOT NULL,
	`ref` text NOT NULL,
	`title` text NOT NULL,
	`category` text NOT NULL,
	`expense_date` text NOT NULL,
	`amount` real NOT NULL,
	`currency` text DEFAULT 'VND' NOT NULL,
	`exchange_rate` real DEFAULT 1 NOT NULL,
	`amount_vnd` integer NOT NULL,
	`merchant` text,
	`invoice_no` text,
	`paid_by` text NOT NULL,
	`employee_id` text,
	`advance_id` text,
	`overhead` integer DEFAULT false NOT NULL,
	`billable` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`status_note` text,
	`submitted_at` integer,
	`approved_by_id` text,
	`approved_at` integer,
	`reimbursement_id` text,
	`supplier_paid_at` integer,
	`note` text,
	`created_by_id` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer,
	FOREIGN KEY (`employee_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `expenses_ref_unique` ON `expenses` (`ref`);--> statement-breakpoint
CREATE INDEX `expense_employee_idx` ON `expenses` (`employee_id`);--> statement-breakpoint
CREATE INDEX `expense_status_idx` ON `expenses` (`status`);--> statement-breakpoint
CREATE TABLE `job_files` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`folder` text NOT NULL,
	`file_name` text NOT NULL,
	`stored_name` text NOT NULL,
	`mime` text,
	`size` integer NOT NULL,
	`uploaded_by_id` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`deleted_at` integer,
	`deleted_by_id` text,
	FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`uploaded_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`deleted_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `job_file_job_idx` ON `job_files` (`job_id`);--> statement-breakpoint
CREATE TABLE `reimbursements` (
	`id` text PRIMARY KEY NOT NULL,
	`ref` text NOT NULL,
	`batch` text,
	`employee_id` text NOT NULL,
	`amount_vnd` integer NOT NULL,
	`paid_on` text NOT NULL,
	`method` text NOT NULL,
	`reference` text,
	`note` text,
	`created_by_id` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reimbursements_ref_unique` ON `reimbursements` (`ref`);--> statement-breakpoint
CREATE TRIGGER `expenses_touch` AFTER UPDATE ON `expenses` FOR EACH ROW WHEN NEW.`updated_at` IS OLD.`updated_at`
BEGIN
  UPDATE `expenses` SET `updated_at` = unixepoch() WHERE `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `advances_touch` AFTER UPDATE ON `advances` FOR EACH ROW WHEN NEW.`updated_at` IS OLD.`updated_at`
BEGIN
  UPDATE `advances` SET `updated_at` = unixepoch() WHERE `id` = NEW.`id`;
END;
