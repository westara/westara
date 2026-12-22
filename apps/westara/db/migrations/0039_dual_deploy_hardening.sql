-- user_instruments: Neon session RLS (missed by 0038)
DROP POLICY IF EXISTS "user_instruments_select" ON "user_instruments";
CREATE POLICY "user_instruments_select" ON "user_instruments"
  FOR SELECT TO public
  USING ("user_id" = (SELECT captain.uid()));

DROP POLICY IF EXISTS "user_instruments_insert" ON "user_instruments";
CREATE POLICY "user_instruments_insert" ON "user_instruments"
  FOR INSERT TO public
  WITH CHECK ("user_id" = (SELECT captain.uid()));

DROP POLICY IF EXISTS "user_instruments_update" ON "user_instruments";
CREATE POLICY "user_instruments_update" ON "user_instruments"
  FOR UPDATE TO public
  USING ("user_id" = (SELECT captain.uid()))
  WITH CHECK ("user_id" = (SELECT captain.uid()));

DROP POLICY IF EXISTS "user_instruments_delete" ON "user_instruments";
CREATE POLICY "user_instruments_delete" ON "user_instruments"
  FOR DELETE TO public
  USING ("user_id" = (SELECT captain.uid()));

-- Webhook idempotency: service role only (captain_app must not touch)
REVOKE ALL ON TABLE "billing_stripe_events" FROM captain_app;