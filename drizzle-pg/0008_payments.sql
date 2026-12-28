CREATE TABLE "payments" (
	"id" text PRIMARY KEY NOT NULL,
	"batch" text NOT NULL,
	"direction" text NOT NULL,
	"date" text NOT NULL,
	"amount" double precision NOT NULL,
	"currency" text NOT NULL,
	"target_type" text,
	"target_id" text,
	"party" text NOT NULL,
	"method" text NOT NULL,
	"account" text,
	"reference" text,
	"note" text,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "stock_costs" (
	"move_id" text PRIMARY KEY NOT NULL,
	"extra_vnd" bigint NOT NULL,
	"updated_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_costs" ADD CONSTRAINT "stock_costs_move_id_stock_moves_id_fk" FOREIGN KEY ("move_id") REFERENCES "public"."stock_moves"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_costs" ADD CONSTRAINT "stock_costs_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_target_idx" ON "payments" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE INDEX "payment_date_idx" ON "payments" USING btree ("date");--> statement-breakpoint
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stock_costs" ENABLE ROW LEVEL SECURITY;
