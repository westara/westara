import { describe, expect, it } from "vitest";

import {
  buildAiFrictionSummary,
  isAiFrictionErrorKind,
} from "@/lib/ops/ai-friction-shared";

describe("buildAiFrictionSummary", () => {
  it("isolates quota and plan kinds", () => {
    const summary = buildAiFrictionSummary({
      monthly_cap: 5,
      rate_limit: 2,
      invalid_key: 3,
      plan_locked: 1,
    });
    expect(summary.frictionFailures).toBe(8);
    expect(summary.totalFailures).toBe(11);
    expect(summary.byKind.map((r) => r.kind)).toEqual([
      "monthly_cap",
      "rate_limit",
      "plan_locked",
    ]);
    expect(summary.detail).toContain("8/11");
  });

  it("handles empty", () => {
    const summary = buildAiFrictionSummary({});
    expect(summary.frictionFailures).toBe(0);
    expect(summary.detail).toMatch(/No AI failures/);
  });
});

describe("isAiFrictionErrorKind", () => {
  it("recognizes known kinds", () => {
    expect(isAiFrictionErrorKind("daily_cap")).toBe(true);
    expect(isAiFrictionErrorKind("invalid_key")).toBe(false);
  });
});
