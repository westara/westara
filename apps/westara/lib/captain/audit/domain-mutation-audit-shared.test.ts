import { describe, expect, it } from "vitest";

import {
  DOMAIN_MUTATION_ACTIONS,
  isDataAuditAction,
  sanitizeDomainMutationMetadata,
} from "@/lib/captain/audit/domain-mutation-audit-shared";

describe("domain mutation audit shared", () => {
  it("classifies only data.* as data audit actions", () => {
    expect(isDataAuditAction("data.budget_tx.create")).toBe(true);
    expect(isDataAuditAction("logbook.update")).toBe(false);
    expect(isDataAuditAction("holdings.rebuild")).toBe(false);
    expect(isDataAuditAction("ops.tenant_view")).toBe(false);
    expect(isDataAuditAction("cron.price_refresh")).toBe(false);
  });

  it("exports a non-empty staff mutation action list", () => {
    expect(DOMAIN_MUTATION_ACTIONS.length).toBeGreaterThan(5);
    expect(DOMAIN_MUTATION_ACTIONS).toContain("data.account.create");
    expect(DOMAIN_MUTATION_ACTIONS).toContain("data.budget_tx.bulk_update");
    expect(DOMAIN_MUTATION_ACTIONS).toContain("data.budget_tx.split");
    expect(DOMAIN_MUTATION_ACTIONS).toContain("data.budget_tx.unsplit");
    expect(DOMAIN_MUTATION_ACTIONS).toContain("data.budget_tx.receipt");
    expect(DOMAIN_MUTATION_ACTIONS).toContain("data.clear.budget");
    expect(DOMAIN_MUTATION_ACTIONS).toContain("data.import.workbook");
    expect(DOMAIN_MUTATION_ACTIONS).toContain("data.budget_rule.starter_seed");
  });

  it("strips monetary and payee keys from metadata", () => {
    const safe = sanitizeDomainMutationMetadata({
      category: "groceries",
      date: "2026-08-12",
      amount: 42.5,
      payee: "REWE",
      iban: "DE00",
      createdCount: 3,
      dataUserId: "550e8400-e29b-41d4-a716-446655440000",
    });
    expect(safe).toEqual({
      category: "groceries",
      date: "2026-08-12",
      createdCount: 3,
      dataUserId: "550e8400-e29b-41d4-a716-446655440000",
    });
  });
});
