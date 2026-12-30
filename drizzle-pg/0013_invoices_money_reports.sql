CREATE TABLE "invoice_details" (
	"invoice" text PRIMARY KEY NOT NULL,
	"currency" text NOT NULL,
	"amount" double precision NOT NULL,
	"rate" double precision,
	"issued_on" text NOT NULL,
	"lines" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "money_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"direction" text NOT NULL,
	"amount" double precision NOT NULL,
	"currency" text NOT NULL,
	"date" text NOT NULL,
	"time" text,
	"party" text NOT NULL,
	"party_bank" text,
	"party_account" text,
	"bank" text,
	"bank_ref" text,
	"content" text,
	"source" text NOT NULL,
	"ref_text" text,
	"note" text,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"kind" text,
	"review_note" text,
	"batch" text,
	"submitted_by_id" text NOT NULL,
	"reviewed_by_id" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "invoice_details" ADD CONSTRAINT "invoice_details_invoice_records_id_fk" FOREIGN KEY ("invoice") REFERENCES "public"."records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "money_reports" ADD CONSTRAINT "money_reports_submitted_by_id_users_id_fk" FOREIGN KEY ("submitted_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "money_reports" ADD CONSTRAINT "money_reports_reviewed_by_id_users_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "money_report_status_idx" ON "money_reports" USING btree ("status");--> statement-breakpoint
CREATE INDEX "money_report_sender_idx" ON "money_reports" USING btree ("submitted_by_id");--> statement-breakpoint
ALTER TABLE "invoice_details" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "money_reports" ENABLE ROW LEVEL SECURITY;
