CREATE TABLE `records` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`job_id` text,
	`customer_id` text,
	`source_id` text,
	`service` text,
	`amount` integer,
	`date` text,
	`state` text NOT NULL,
	`note` text,
	`actor_id` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `staff` (
	`id` text PRIMARY KEY NOT NULL,
	`responsibility` text,
	`manager` text,
	`capacity` integer NOT NULL,
	`away` text,
	FOREIGN KEY (`id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`manager`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `jobs` ADD `master_id` text;--> statement-breakpoint
ALTER TABLE `jobs` ADD `service` text;--> statement-breakpoint
ALTER TABLE `jobs` ADD `instructions` text;
--> statement-breakpoint
ALTER TABLE customers ADD contact text;
--> statement-breakpoint
ALTER TABLE customers ADD address text;
--> statement-breakpoint
INSERT INTO customers(id,name,short_name,hidden) VALUES('pending-client','—','—',1);
--> statement-breakpoint
UPDATE jobs SET service=(SELECT CASE code WHEN 'AGENCY' THEN 'AGY' WHEN 'CREW' THEN 'CC' WHEN 'DUNNAGE' THEN 'DN' WHEN 'SPARE' THEN 'SPP' END FROM departments WHERE id=jobs.department_id);
--> statement-breakpoint
INSERT INTO jobs(id,code,title,customer_id,department_id,service,vessel_name,port,eta,etd,created_at)
SELECT 'call-'||id,ref,vessel_name,'pending-client',(SELECT id FROM departments WHERE code='AGENCY'),'AGY',vessel_name,port,arrival_date,departure_date,created_at FROM agency_calls WHERE ref NOT IN (SELECT code FROM jobs);
--> statement-breakpoint
CREATE TRIGGER call_master AFTER INSERT ON agency_calls BEGIN
 INSERT INTO jobs(id,code,title,customer_id,department_id,service,vessel_name,port,eta,etd)
 SELECT 'call-'||new.id,new.ref,new.vessel_name,'pending-client',(SELECT id FROM departments WHERE code='AGENCY'),'AGY',new.vessel_name,new.port,new.arrival_date,new.departure_date WHERE NOT EXISTS(SELECT 1 FROM jobs WHERE code=new.ref);
END;
--> statement-breakpoint
CREATE TRIGGER call_sync AFTER UPDATE OF vessel_name,port,arrival_date,departure_date ON agency_calls BEGIN
 UPDATE jobs SET title=CASE WHEN title=old.vessel_name THEN new.vessel_name ELSE title END,vessel_name=new.vessel_name,port=new.port,eta=new.arrival_date,etd=new.departure_date WHERE code=new.ref;
END;
--> statement-breakpoint
CREATE TRIGGER job_sync AFTER UPDATE OF vessel_name,port,eta,etd,customer_id ON jobs WHEN new.service='AGY' BEGIN
 UPDATE agency_calls SET vessel_name=coalesce(new.vessel_name,new.title),port=new.port,arrival_date=new.eta,departure_date=new.etd WHERE ref=new.code AND (vessel_name IS NOT coalesce(new.vessel_name,new.title) OR port IS NOT new.port OR arrival_date IS NOT new.eta OR departure_date IS NOT new.etd);
 UPDATE jobs SET vessel_name=new.vessel_name,port=new.port,customer_id=new.customer_id WHERE master_id=new.id;
END;
--> statement-breakpoint
CREATE INDEX jobs_master ON jobs(master_id);
--> statement-breakpoint
CREATE UNIQUE INDEX converted_once ON records(source_id) WHERE kind='quote';
