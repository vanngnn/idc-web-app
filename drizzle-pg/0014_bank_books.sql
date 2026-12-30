CREATE TABLE "bank_accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"bank" text,
	"currency" text NOT NULL,
	"last4" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_advances" (
	"payment_id" text PRIMARY KEY NOT NULL,
	"job_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transaction_details" (
	"key" text PRIMARY KEY NOT NULL,
	"account_id" text,
	"to_account_id" text,
	"time" text,
	"matched_at" timestamp with time zone,
	"matched_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "money_reports" ADD COLUMN "payer" text;--> statement-breakpoint
ALTER TABLE "money_reports" ADD COLUMN "payer_account" text;--> statement-breakpoint
ALTER TABLE "money_reports" ADD COLUMN "checked" text;--> statement-breakpoint
ALTER TABLE "money_reports" ADD COLUMN "image_hash" text;--> statement-breakpoint
ALTER TABLE "money_reports" ADD COLUMN "not_duplicate" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_advances" ADD CONSTRAINT "payment_advances_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_advances" ADD CONSTRAINT "payment_advances_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_details" ADD CONSTRAINT "transaction_details_account_id_bank_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_details" ADD CONSTRAINT "transaction_details_to_account_id_bank_accounts_id_fk" FOREIGN KEY ("to_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_details" ADD CONSTRAINT "transaction_details_matched_by_id_users_id_fk" FOREIGN KEY ("matched_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "transaction_details" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payment_advances" ENABLE ROW LEVEL SECURITY;
