CREATE TABLE "bill_details" (
	"bill" text PRIMARY KEY NOT NULL,
	"qty" double precision,
	"unit" text,
	"price" bigint,
	"extra_vnd" bigint DEFAULT 0 NOT NULL,
	"vat" double precision DEFAULT 0 NOT NULL,
	"stock" boolean DEFAULT false NOT NULL,
	"material_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_devices" (
	"session_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"agent" text,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bill_details" ADD CONSTRAINT "bill_details_material_id_materials_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."materials"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_devices" ADD CONSTRAINT "user_devices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_device_user_idx" ON "user_devices" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "bill_details" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_devices" ENABLE ROW LEVEL SECURITY;
