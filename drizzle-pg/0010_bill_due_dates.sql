CREATE TABLE "bill_due_dates" (
	"bill" text PRIMARY KEY NOT NULL,
	"due_date" text NOT NULL,
	"updated_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bill_due_dates" ADD CONSTRAINT "bill_due_dates_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_due_dates" ENABLE ROW LEVEL SECURITY;
