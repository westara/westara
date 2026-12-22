import { describe, expect, it } from "vitest";

import {
  REFERRAL_REWARD_MONTHS_PER_YEAR,
  referralRewardCalendarYear,
  referralRewardMonthAllowed,
  referralRewardMonthsRemaining,
} from "@/lib/captain/referral/referral-reward-cap-shared";

const NOW = new Date("2026-10-20T10:00:00Z");

describe("referral reward cap", () => {
  it("allows 12 months in a calendar year and refuses the 13th", () => {
    expect(REFERRAL_REWARD_MONTHS_PER_YEAR).toBe(12);
    expect(
      referralRewardMonthsRemaining({
        monthsGranted: 11,
        year: 2026,
        now: NOW,
      }),
    ).toBe(1);
    expect(
      referralRewardMonthsRemaining({
        monthsGranted: 12,
        year: 2026,
        now: NOW,
      }),
    ).toBe(0);
    expect(
      referralRewardMonthAllowed({ monthsGranted: 11, year: 2026, now: NOW }),
    ).toBe(true);
    expect(
      referralRewardMonthAllowed({ monthsGranted: 12, year: 2026, now: NOW }),
    ).toBe(false);
  });

  it("never reports a negative remainder", () => {
    expect(
      referralRewardMonthsRemaining({
        monthsGranted: 20,
        year: 2026,
        now: NOW,
      }),
    ).toBe(0);
    expect(
      referralRewardMonthsRemaining({
        monthsGranted: -5,
        year: 2026,
        now: NOW,
      }),
    ).toBe(12);
  });

  it("counts the year in UTC", () => {
    expect(referralRewardCalendarYear(NOW)).toBe(2026);
    // 2026-12-31 23:30 UTC is still 2026.
    expect(referralRewardCalendarYear(new Date("2026-12-31T23:30:00Z"))).toBe(
      2026,
    );
    // 2027-01-01 00:30 UTC is already 2027.
    expect(referralRewardCalendarYear(new Date("2027-01-01T00:30:00Z"))).toBe(
      2027,
    );
  });

  it("does not carry last year's months into this year's cap", () => {
    // A household at the cap in 2026 starts fresh in 2027.
    expect(
      referralRewardMonthsRemaining({
        monthsGranted: 12,
        year: 2026,
        now: NOW,
      }),
    ).toBe(0);
    expect(
      referralRewardMonthsRemaining({
        monthsGranted: 12,
        year: 2025,
        now: NOW,
      }),
    ).toBe(12);
  });
});
