-- Product funnel: one row per household per Europe/Berlin calendar day
-- with a successful sign-in. Household id and the day only.
-- No user id, IP address, session token, email, or referrer.
-- Applying migrations on prod Neon runs this file. Do not edit it after apply.

CREATE TABLE "household_login_days" (
	"household_id" uuid NOT NULL,
	"day" date NOT NULL,
	CONSTRAINT "household_login_days_pkey" PRIMARY KEY ("household_id", "day")
);
--> statement-breakpoint
ALTER TABLE "household_login_days" ADD CONSTRAINT "household_login_days_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "household_login_days" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "household_login_days" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    REVOKE ALL ON TABLE "household_login_days" FROM captain_app;
  END IF;
END $$;
