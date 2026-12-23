ALTER TABLE `customers` ADD `updated_at` integer;--> statement-breakpoint
ALTER TABLE `customers` ADD `created_by_id` text REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `jobs` ADD `updated_at` integer;--> statement-breakpoint
ALTER TABLE `jobs` ADD `created_by_id` text REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `jobs` ADD `completed_at` integer;--> statement-breakpoint
CREATE TRIGGER `jobs_touch` AFTER UPDATE ON `jobs` FOR EACH ROW WHEN NEW.`updated_at` IS OLD.`updated_at`
BEGIN
  UPDATE `jobs` SET
    `updated_at` = unixepoch(),
    `completed_at` = CASE
      WHEN NEW.`status` = 'DONE' AND OLD.`status` != 'DONE' THEN unixepoch()
      WHEN NEW.`status` != 'DONE' THEN NULL
      ELSE NEW.`completed_at`
    END
  WHERE `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `customers_touch` AFTER UPDATE ON `customers` FOR EACH ROW WHEN NEW.`updated_at` IS OLD.`updated_at`
BEGIN
  UPDATE `customers` SET `updated_at` = unixepoch() WHERE `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `jobs_created_at_readonly` BEFORE UPDATE OF `created_at` ON `jobs` FOR EACH ROW WHEN NEW.`created_at` IS NOT OLD.`created_at`
BEGIN
  SELECT RAISE(ABORT, 'created_at is read-only');
END;
--> statement-breakpoint
CREATE TRIGGER `customers_created_at_readonly` BEFORE UPDATE OF `created_at` ON `customers` FOR EACH ROW WHEN NEW.`created_at` IS NOT OLD.`created_at`
BEGIN
  SELECT RAISE(ABORT, 'created_at is read-only');
END;
