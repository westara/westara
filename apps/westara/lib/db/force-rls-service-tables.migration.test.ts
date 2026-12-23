import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const repoRoot = path.join(process.cwd(), "../..");

describe("service-table RLS migration", () => {
  const sql = readFileSync(
    path.join(
      repoRoot,
      "apps/westara/db/migrations/0160_force_rls_service_tables.sql",
    ),
    "utf8",
  );

  it("forces the support tables and enables contract requests", () => {
    for (const table of [
      "support_tickets",
      "support_ticket_messages",
      "support_privacy_log",
      "contract_support_links",
      "contract_requests",
    ]) {
      expect(sql).toContain(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY`);
    }
    expect(sql).toContain(
      'ALTER TABLE "contract_requests" ENABLE ROW LEVEL SECURITY',
    );
  });

  it("revokes captain_app on the leftover service grants", () => {
    for (const table of [
      "auth_funnel_daily",
      "billing_btcpay_events",
      "billing_campaigns",
      "billing_donation_events_archive",
      "billing_offers",
      "household_billing_archive",
      "contract_requests",
      "support_tickets",
    ]) {
      expect(sql).toContain(`REVOKE ALL ON TABLE "${table}" FROM captain_app`);
    }
  });

  it("forces every RLS-enabled table, including those with no policies", () => {
    const script = readFileSync(
      path.join(repoRoot, "scripts/apply-force-rls.mts"),
      "utf8",
    );
    const helper = readFileSync(
      path.join(repoRoot, "scripts/force-rls-tables.mts"),
      "utf8",
    );
    expect(script).toContain("forceRlsOnEnabledTables");
    expect(helper).toContain("c.relrowsecurity = true");
    expect(helper).not.toContain("pg_policies");
  });
});
