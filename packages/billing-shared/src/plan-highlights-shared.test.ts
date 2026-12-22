import { describe, expect, it } from "vitest";

import {
  formatPlanHighlightEn,
  planHighlightKeys,
} from "./plan-highlights-shared";

describe("formatPlanHighlightEn", () => {
  it("formats static and parameterized lines", () => {
    expect(formatPlanHighlightEn("starterOverview")).toMatch(/Morning/);
    expect(formatPlanHighlightEn("symbols", { count: 25 })).toContain("25");
    expect(formatPlanHighlightEn("members", { count: 6 })).toContain("6");
  });
});

describe("planHighlightKeys", () => {
  it("returns Free starter bullets", () => {
    const keys = planHighlightKeys("saas_free").map((l) => l.key);
    expect(keys).toContain("starterOverview");
    expect(keys).toContain("symbols");
    expect(keys).toContain("dataExport");
  });

  it("returns Solo / Family with sharing or depth signals", () => {
    const solo = planHighlightKeys("saas_pro").map((l) => l.key);
    expect(solo.length).toBeGreaterThan(2);
    expect(solo).toContain("aiInsights");

    const family = planHighlightKeys("saas_family").map((l) => l.key);
    expect(family.some((k) => k === "familyInvites" || k === "members")).toBe(
      true,
    );
  });
});
