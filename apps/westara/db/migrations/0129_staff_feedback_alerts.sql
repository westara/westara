-- Personal ops alerts for new in-app feedback.
-- Service/owner connection only. captain_app must not read phone numbers or tokens.

CREATE TABLE IF NOT EXISTS "staff_feedback_alerts" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"email_enabled" boolean DEFAULT false NOT NULL,
	"whatsapp_e164" text,
	"whatsapp_opt_in_at" timestamp with time zone,
	"whatsapp_pending_e164" text,
	"whatsapp_confirm_token_hash" text,
	"whatsapp_confirm_expires_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "staff_feedback_alerts" ADD CONSTRAINT "staff_feedback_alerts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;

CREATE TABLE IF NOT EXISTS "staff_feedback_alert_deliveries" (
	"feedback_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_feedback_alert_deliveries_pk" PRIMARY KEY("feedback_id","user_id","channel")
);

ALTER TABLE "staff_feedback_alert_deliveries" ADD CONSTRAINT "staff_feedback_alert_deliveries_feedback_id_fk" FOREIGN KEY ("feedback_id") REFERENCES "public"."user_feedback"("id") ON DELETE cascade ON UPDATE no action;

ALTER TABLE "staff_feedback_alert_deliveries" ADD CONSTRAINT "staff_feedback_alert_deliveries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;

ALTER TABLE "staff_feedback_alert_deliveries" ADD CONSTRAINT "staff_feedback_alert_deliveries_channel_check" CHECK ("channel" IN ('email', 'whatsapp'));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    REVOKE ALL ON TABLE "staff_feedback_alerts" FROM captain_app;
    REVOKE ALL ON TABLE "staff_feedback_alert_deliveries" FROM captain_app;
  END IF;
END $$;
