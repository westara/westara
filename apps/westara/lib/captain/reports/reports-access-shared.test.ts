import { describe, expect, it } from "vitest";

import {
  filterReportsNavGroups,
  filterReportsNavItems,
  isReportsHref,
  REPORTS_PLAN_FEATURE,
  resolveReportsAccess,
} from "@/lib/captain/reports/reports-access-shared";
import type { EntitlementSnapshot } from "@/lib/entitlements/catalog-shared";
import { getPlanDefinition } from "@/lib/entitlements/plans-shared";

function snapshot(
  planId: EntitlementSnapshot["planId"],
  billingMode: EntitlementSnapshot["billingMode"],
): EntitlementSnapshot {
  const plan = getPlanDefinition(planId);
  return {
    planId,
    billingMode,
    features: { ...plan.features },
    quotas: { ...plan.quotas },
    supporterTier: "none",
    source: "plan",
  };
}

describe("reports plan gate", () => {
  it("uses the advanced_reports feature (/plans: Jahres- & Leistungsberichte)", () => {
    expect(REPORTS_PLAN_FEATURE).toBe("advanced_reports");
  });

  it("allows Solo, Familie and the signup trial; blocks Free", () => {
    const saas = true;
    expect(
      resolveReportsAccess({
        saas,
        entitlements: snapshot("saas_pro", "subscription"),
      }),
    ).toBe(true);
    expect(
      resolveReportsAccess({
        saas,
        entitlements: snapshot("saas_family", "subscription"),
      }),
    ).toBe(true);
    // Trial snapshot can still carry Free flags; the trial grants Solo.
    expect(
      resolveReportsAccess({
        saas,
        entitlements: snapshot("saas_free", "trial"),
      }),
    ).toBe(true);
    expect(
      resolveReportsAccess({
        saas,
        entitlements: snapshot("saas_free", "none"),
      }),
    ).toBe(false);
  });

  it("fails closed on SaaS without entitlements and stays open off SaaS", () => {
    expect(resolveReportsAccess({ saas: true, entitlements: null })).toBe(
      false,
    );
    expect(resolveReportsAccess({ saas: false, entitlements: null })).toBe(
      true,
    );
  });

  it("drops report nav items and the emptied group only when locked", () => {
    const groups = [
      { id: "portfolio", items: [{ href: "/fleet" }] },
      {
        id: "reports",
        items: [{ href: "/reports/realized" }, { href: "/reports/aum" }],
      },
      { id: "empty", items: [] as { href: string }[] },
    ];
    expect(filterReportsNavGroups(groups, true)).toBe(groups);
    expect(
      filterReportsNavGroups(groups, false).map((group) => group.id),
    ).toEqual(["portfolio", "empty"]);
    expect(
      filterReportsNavItems(
        [{ href: "/bridge" }, { href: "/reports/closed" }],
        false,
      ),
    ).toEqual([{ href: "/bridge" }]);
  });

  it("keeps the Berichte page itself reachable on Free", () => {
    expect(
      filterReportsNavItems(
        [{ href: "/reports" }, { href: "/reports/aum" }],
        false,
      ),
    ).toEqual([{ href: "/reports" }]);
  });

  it("matches /reports paths only", () => {
    expect(isReportsHref("/reports")).toBe(true);
    expect(isReportsHref("/reports/aum")).toBe(true);
    expect(isReportsHref("/reportsx")).toBe(false);
    expect(isReportsHref("/settings/reports")).toBe(false);
  });
});
