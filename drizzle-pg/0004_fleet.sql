CREATE TABLE "ship_owners" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"tax_code" text,
	"address" text,
	"pic" text,
	"phone" text,
	"email" text,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ship_owners_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "vessels" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"aliases" text,
	"imo" text,
	"flag" text,
	"owner_id" text,
	"note" text,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vessels_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "ship_owners" ADD CONSTRAINT "ship_owners_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vessels" ADD CONSTRAINT "vessels_owner_id_ship_owners_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."ship_owners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vessels" ADD CONSTRAINT "vessels_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vessel_owner_idx" ON "vessels" USING btree ("owner_id");--> statement-breakpoint
ALTER TABLE "ship_owners" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vessels" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
INSERT INTO "vessels" ("id", "name")
SELECT gen_random_uuid()::text, n FROM (
	SELECT DISTINCT upper(regexp_replace(btrim(normalize(v, NFC)), '\s+', ' ', 'g')) AS n FROM (
		SELECT "vessel_name" AS v FROM "agency_calls"
		UNION ALL
		SELECT "vessel_name" FROM "jobs" WHERE "service" = 'AGY' AND "master_id" IS NULL
	) AS a
) AS b WHERE n <> '';
