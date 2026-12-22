CREATE TABLE IF NOT EXISTS "staff_sso_links" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"provider" text DEFAULT 'google-staff' NOT NULL,
	"email" text NOT NULL,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "staff_sso_links" ADD CONSTRAINT "staff_sso_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;