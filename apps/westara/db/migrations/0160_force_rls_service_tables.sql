-- Service-only tables. Zero policies deny every role that does not bypass RLS.
-- Support tables and contract_requests are not created by this journal, so
-- skip them on a fresh database. The billing and funnel tables are.

DO $$
BEGIN
  IF to_regclass('public.support_tickets') IS NOT NULL THEN
    ALTER TABLE "support_tickets" FORCE ROW LEVEL SECURITY;
  END IF;
  IF to_regclass('public.support_ticket_messages') IS NOT NULL THEN
    ALTER TABLE "support_ticket_messages" FORCE ROW LEVEL SECURITY;
  END IF;
  IF to_regclass('public.support_privacy_log') IS NOT NULL THEN
    ALTER TABLE "support_privacy_log" FORCE ROW LEVEL SECURITY;
  END IF;
  IF to_regclass('public.contract_support_links') IS NOT NULL THEN
    ALTER TABLE "contract_support_links" FORCE ROW LEVEL SECURITY;
  END IF;
  IF to_regclass('public.contract_requests') IS NOT NULL THEN
    ALTER TABLE "contract_requests" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE "contract_requests" FORCE ROW LEVEL SECURITY;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'captain_app') THEN
    IF to_regclass('public.support_tickets') IS NOT NULL THEN
      REVOKE ALL ON TABLE "support_tickets" FROM captain_app;
    END IF;
    IF to_regclass('public.support_ticket_messages') IS NOT NULL THEN
      REVOKE ALL ON TABLE "support_ticket_messages" FROM captain_app;
    END IF;
    IF to_regclass('public.support_privacy_log') IS NOT NULL THEN
      REVOKE ALL ON TABLE "support_privacy_log" FROM captain_app;
    END IF;
    IF to_regclass('public.contract_support_links') IS NOT NULL THEN
      REVOKE ALL ON TABLE "contract_support_links" FROM captain_app;
    END IF;
    IF to_regclass('public.contract_requests') IS NOT NULL THEN
      REVOKE ALL ON TABLE "contract_requests" FROM captain_app;
    END IF;
    REVOKE ALL ON TABLE "auth_funnel_daily" FROM captain_app;
    REVOKE ALL ON TABLE "billing_btcpay_events" FROM captain_app;
    REVOKE ALL ON TABLE "billing_campaigns" FROM captain_app;
    REVOKE ALL ON TABLE "billing_donation_events_archive" FROM captain_app;
    REVOKE ALL ON TABLE "billing_offers" FROM captain_app;
    REVOKE ALL ON TABLE "household_billing_archive" FROM captain_app;
  END IF;
END $$;
