import { describe, expect, it } from "vitest";

import {
  AUTH_FUNNEL_LAYOUT_MAX_LEN,
  AUTH_FUNNEL_LOAD_DAYS_MAX,
  authFunnelWindowStartDay,
  buildAuthFunnelPulseSlice,
  clampAuthFunnelLoadDays,
  defaultAuthFunnelLayout,
  formatAuthFunnelRate,
  normalizeAuthFunnelLayout,
  safeRate,
  sumEventCounts,
  utcDayString,
} from "@/lib/analytics/auth-funnel-outcomes-shared";

describe("auth funnel outcomes shared", () => {
  it("sums event counts and ignores non-positive", () => {
    expect(
      sumEventCounts(
        [
          { event: "login_success", count: 3 },
          { event: "login_failed", count: 1 },
          { event: "login_success", count: 2 },
          { event: "login_success", count: -1 },
        ],
        "login_success",
      ),
    ).toBe(5);
  });

  it("builds rates safely", () => {
    expect(safeRate(1, 0)).toBeNull();
    expect(safeRate(-1, 4)).toBeNull();
    expect(safeRate(1, 4)).toBe(0.25);
    const slice = buildAuthFunnelPulseSlice([
      { event: "login_success", count: 7 },
      { event: "login_failed", count: 3 },
      { event: "signup_completed", count: 10 },
      { event: "email_verified", count: 4 },
    ]);
    expect(slice.loginErrorRate7d).toBeCloseTo(0.3);
    expect(slice.signupToVerifiedRate7d).toBeCloseTo(0.4);
    expect(formatAuthFunnelRate(slice.loginErrorRate7d)).toBe("30\u00a0%");
    expect(formatAuthFunnelRate(null)).toBe("—");
  });

  it("computes inclusive UTC window start", () => {
    const now = new Date("2026-07-30T15:30:00.000Z");
    expect(utcDayString(now)).toBe("2026-07-30");
    expect(authFunnelWindowStartDay(7, now)).toBe("2026-07-24");
    expect(authFunnelWindowStartDay(1, now)).toBe("2026-07-30");
    expect(authFunnelWindowStartDay(0, now)).toBe("2026-07-30");
  });

  it("normalizes layout tags and load windows", () => {
    expect(normalizeAuthFunnelLayout(null)).toBe(defaultAuthFunnelLayout());
    expect(normalizeAuthFunnelLayout("  ")).toBe(defaultAuthFunnelLayout());
    expect(normalizeAuthFunnelLayout("  ab  ")).toBe("ab");
    expect(normalizeAuthFunnelLayout("x".repeat(100))).toHaveLength(
      AUTH_FUNNEL_LAYOUT_MAX_LEN,
    );
    expect(clampAuthFunnelLoadDays(Number.NaN)).toBe(7);
    expect(clampAuthFunnelLoadDays(0)).toBe(1);
    expect(clampAuthFunnelLoadDays(999)).toBe(AUTH_FUNNEL_LOAD_DAYS_MAX);
    expect(clampAuthFunnelLoadDays(14.9)).toBe(14);
  });
});
