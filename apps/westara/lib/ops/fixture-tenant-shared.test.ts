import { describe, expect, it } from "vitest";

import {
  FIXTURE_TENANT_EMAIL_PATTERN,
  isDemoTenantEmail,
  isExcludedFromRealMetrics,
  isFixtureTenantEmail,
  partitionHouseholdCounts,
  SHARED_E2E_CAPTAIN_EMAIL,
} from "@/lib/ops/fixture-tenant-shared";

describe("isDemoTenantEmail", () => {
  it("matches demo- and demo_ at example.com only", () => {
    expect(isDemoTenantEmail("demo-empty@example.com")).toBe(true);
    expect(isDemoTenantEmail("demo_family@example.com")).toBe(true);
    expect(isDemoTenantEmail("DEMO-SOLO@EXAMPLE.COM")).toBe(true);
    expect(isDemoTenantEmail("demo@example.com")).toBe(false);
    expect(isDemoTenantEmail("e2e-demo@example.com")).toBe(false);
    expect(isDemoTenantEmail("demo-empty@westara.io")).toBe(false);
    expect(isFixtureTenantEmail("demo-empty@example.com")).toBe(false);
  });
});

describe("isExcludedFromRealMetrics", () => {
  it("excludes demo and disposable fixtures, not a normal captain", () => {
    expect(isExcludedFromRealMetrics("demo-empty@example.com")).toBe(true);
    expect(isExcludedFromRealMetrics("vitest-1@example.com")).toBe(true);
    expect(isExcludedFromRealMetrics("someone@gmail.com")).toBe(false);
    expect(isExcludedFromRealMetrics(SHARED_E2E_CAPTAIN_EMAIL)).toBe(false);
    expect(
      isExcludedFromRealMetrics(SHARED_E2E_CAPTAIN_EMAIL, {
        includeSharedE2eCaptain: true,
      }),
    ).toBe(true);
  });
});

describe("isFixtureTenantEmail", () => {
  it("flags e2e, vitest, rls, debug, and ui example.com addresses", () => {
    expect(isFixtureTenantEmail("e2e-rescue-123@example.com")).toBe(true);
    expect(isFixtureTenantEmail("e2e_underscore@example.com")).toBe(true);
    expect(isFixtureTenantEmail("e2e-saas-99@example.com")).toBe(true);
    expect(isFixtureTenantEmail("e2e-explore-1@example.com")).toBe(true);
    expect(isFixtureTenantEmail("vitest-hh-delete-1@example.com")).toBe(true);
    expect(isFixtureTenantEmail("VITEST-FOO@EXAMPLE.COM")).toBe(true);
    expect(isFixtureTenantEmail("rls-1784103731551-a@example.com")).toBe(true);
    expect(isFixtureTenantEmail("debug-hh-123@example.com")).toBe(true);
    expect(isFixtureTenantEmail("ui-onb-1786979836082@example.com")).toBe(true);
    expect(isFixtureTenantEmail("ui-onb-check-1@example.com")).toBe(true);
    expect(isFixtureTenantEmail("ui_onb_de@example.com")).toBe(true);
  });

  it("keeps shared e2e captain unless opted in", () => {
    expect(isFixtureTenantEmail(SHARED_E2E_CAPTAIN_EMAIL)).toBe(false);
    expect(
      isFixtureTenantEmail(SHARED_E2E_CAPTAIN_EMAIL, {
        includeSharedE2eCaptain: true,
      }),
    ).toBe(true);
  });

  it("never flags real-looking consumer domains", () => {
    expect(isFixtureTenantEmail("max.a.beispiel@example.net")).toBe(false);
    expect(isFixtureTenantEmail("ana.k@example.org")).toBe(false);
    expect(isFixtureTenantEmail("someone@gmail.com")).toBe(false);
    expect(isFixtureTenantEmail("note2e-prefix@example.com")).toBe(false);
  });

  it("exports a Postgres-compatible pattern used by Ops tenant browse", () => {
    const re = new RegExp(FIXTURE_TENANT_EMAIL_PATTERN, "i");
    expect(re.test("vitest-ledger-btc-1@example.com")).toBe(true);
    expect(re.test(SHARED_E2E_CAPTAIN_EMAIL)).toBe(false);
    expect(re.test("person@example.com")).toBe(false);
  });
});

describe("partitionHouseholdCounts", () => {
  it("splits total into real and fixture", () => {
    expect(partitionHouseholdCounts({ total: 40, fixture: 37 })).toEqual({
      total: 40,
      fixture: 37,
      real: 3,
    });
  });
});
