CREATE TABLE "expense_sheets" (
	"expense_id" text PRIMARY KEY NOT NULL,
	"batch" text NOT NULL,
	"job_id" text NOT NULL,
	"template" text NOT NULL,
	"data" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "expense_sheets" ADD CONSTRAINT "expense_sheets_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_sheets" ADD CONSTRAINT "expense_sheets_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "expense_sheet_batch_idx" ON "expense_sheets" USING btree ("batch");--> statement-breakpoint
ALTER TABLE "expense_sheets" ENABLE ROW LEVEL SECURITY;