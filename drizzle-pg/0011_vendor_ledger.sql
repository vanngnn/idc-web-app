CREATE TABLE "ledger_files" (
	"id" text PRIMARY KEY NOT NULL,
	"owner" text NOT NULL,
	"file_name" text NOT NULL,
	"mime" text,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"uploaded_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_slips" (
	"batch" text PRIMARY KEY NOT NULL,
	"ref" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_slips_ref_unique" UNIQUE("ref")
);
--> statement-breakpoint
CREATE TABLE "vendor_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"vendor" text NOT NULL,
	"party" text NOT NULL,
	"kind" text NOT NULL,
	"date" text NOT NULL,
	"amount_vnd" bigint NOT NULL,
	"job_id" text,
	"note" text,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "ledger_files" ADD CONSTRAINT "ledger_files_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_entries" ADD CONSTRAINT "vendor_entries_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_entries" ADD CONSTRAINT "vendor_entries_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ledger_file_owner_idx" ON "ledger_files" USING btree ("owner");--> statement-breakpoint
CREATE INDEX "vendor_entry_vendor_idx" ON "vendor_entries" USING btree ("vendor");--> statement-breakpoint
ALTER TABLE "payment_slips" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vendor_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ledger_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- payments to vendors made before this get their number too, oldest first
INSERT INTO "payment_slips" ("batch", "ref")
SELECT "batch", 'PAY' || "yy" || '-' || lpad((row_number() OVER (PARTITION BY "yy" ORDER BY "date", "at"))::text, 4, '0')
FROM (SELECT "batch", substr(min("date"), 3, 2) AS "yy", min("date") AS "date", min("created_at") AS "at" FROM "payments" WHERE "direction" = 'OUT' AND "target_type" IS NOT NULL AND "deleted_at" IS NULL GROUP BY "batch") AS p;
