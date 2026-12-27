CREATE TABLE "user_departments" (
	"user_id" text PRIMARY KEY NOT NULL,
	"department_id" text NOT NULL,
	"position" text DEFAULT 'STAFF' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_departments" ADD CONSTRAINT "user_departments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_departments" ADD CONSTRAINT "user_departments_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_department_idx" ON "user_departments" USING btree ("department_id");--> statement-breakpoint
ALTER TABLE "user_departments" ENABLE ROW LEVEL SECURITY;
