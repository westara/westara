import { readFileSync } from "node:fs";
import path from "node:path";
import { MARKETING_LOCALES } from "@captain/marketing-shared";
import { describe, expect, it } from "vitest";

import {
  accountCreatedAtCountsAsFirstImport,
  berlinCalendarDate,
  buildFunnelAttribution,
  buildFunnelWeeks,
  countFirstNetWorthCohort,
  countPaidStartUnknown,
  FUNNEL_STARTER_ACCOUNT_WINDOW_MS,
  type FunnelHouseholdFact,
  funnelWeeksToCsv,
  isoWeekOfCivilDate,
  paidStartUnknownFromCell,
  summarizeWeeklyFunnelPulse,
} from "@/lib/analytics/funnel-shared";

const NOW = new Date("2026-03-18T12:00:00.000Z");

function sqlPredicate(source: string, marker: string): string {
  const end = source.indexOf(marker);
  if (end < 0) throw new Error(`missing ${marker}`);
  const start = source.lastIndexOf("hb.billing_mode", end);
  if (start < 0) throw new Error(`missing billing_mode before ${marker}`);
  return source.slice(start, end);
}

function fact(
  overrides: Partial<FunnelHouseholdFact> &
    Pick<FunnelHouseholdFact, "signedUpAt">,
): FunnelHouseholdFact {
  return {
    locale: "de",
    isDemo: false,
    ownerEmail: "ada@westara.io",
    firstImportAt: null,
    loginDays: [],
    paidStartedAt: null,
    paidStartUnknown: false,
    trialUsedAt: null,
    firstNetWorthAt: null,
    firstRealBookAt: null,
    onboardingCompletedAt: null,
    ...overrides,
  };
}

describe("product funnel weeks", () => {
  it("uses the Berlin calendar date for the ISO week", () => {
    expect(berlinCalendarDate(new Date("2026-06-14T22:30:00.000Z"))).toBe(
      "2026-06-15",
    );
    expect(berlinCalendarDate(new Date("2026-06-14T21:00:00.000Z"))).toBe(
      "2026-06-14",
    );
    expect(isoWeekOfCivilDate("2026-03-18")).toEqual({
      isoYear: 2026,
      isoWeek: 12,
      weekStart: "2026-03-16",
    });
  });

  it("emits twelve weeks and leaves empty weeks at zero", () => {
    const weeks = buildFunnelWeeks([], NOW);
    expect(weeks).toHaveLength(12);
    expect(weeks[0]?.label).toBe("2026-W12");
    expect(weeks[0]?.weekStart).toBe("2026-03-16");
    expect(weeks[11]?.weekStart).toBe("2025-12-29");
    expect(weeks.every((week) => week.signUps === 0)).toBe(true);
    expect(weeks.every((week) => week.visits === null)).toBe(true);
    expect(weeks.every((week) => week.signupClicks === null)).toBe(true);
  });

  it("counts day 6 and day 10 and skips day 5 and day 11", () => {
    const signedUpAt = "2026-03-02T12:00:00.000Z";
    const weeks = buildFunnelWeeks(
      [
        fact({
          signedUpAt,
          loginDays: ["2026-03-07"],
          ownerEmail: "a@westara.io",
        }),
        fact({
          signedUpAt,
          loginDays: ["2026-03-08"],
          ownerEmail: "b@westara.io",
        }),
        fact({
          signedUpAt,
          loginDays: ["2026-03-12"],
          ownerEmail: "c@westara.io",
        }),
        fact({
          signedUpAt,
          loginDays: ["2026-03-13"],
          ownerEmail: "d@westara.io",
        }),
      ],
      NOW,
    );
    const week = weeks.find((row) => row.weekStart === "2026-03-02");
    expect(week?.signUps).toBe(4);
    expect(week?.day7Returns).toBe(2);
  });

  it("does not move the paid week when a later billing update is not a payment", () => {
    const signedUpAt = "2026-01-06T00:00:00.000Z";
    const firstPaid = "2026-01-10T12:00:00.000Z";
    const beforeSignup = "2026-01-05T23:59:59.000Z";
    const query = readFileSync(
      path.join(import.meta.dirname, "funnel-query.ts"),
      "utf8",
    );
    const stripeCase = query.slice(
      query.indexOf("CASE"),
      query.indexOf("AS stripe_paid_at"),
    );
    expect(stripeCase).toContain("hb.first_paid_at");
    expect(stripeCase).not.toContain("updated_at");
    expect(stripeCase).not.toContain("subscription_status");
    expect(query).toContain("household_billing_archive");
    expect(query).toContain("billing_tax_documents");

    const stable = buildFunnelWeeks(
      [
        fact({
          signedUpAt,
          paidStartedAt: firstPaid,
          trialUsedAt: signedUpAt,
          ownerEmail: "ada@westara.io",
        }),
      ],
      NOW,
    );
    const unknownWeek = buildFunnelWeeks(
      [
        fact({
          signedUpAt,
          paidStartedAt: null,
          trialUsedAt: signedUpAt,
          ownerEmail: "ada@westara.io",
        }),
      ],
      NOW,
    );
    const preSignup = buildFunnelWeeks(
      [
        fact({
          signedUpAt,
          paidStartedAt: beforeSignup,
          trialUsedAt: signedUpAt,
          ownerEmail: "ada@westara.io",
        }),
      ],
      NOW,
    );
    const week = stable.find((row) => row.weekStart === "2026-01-05");
    expect(week?.conversions).toBe(1);
    expect(week?.signUps).toBe(1);
    expect(
      unknownWeek.find((row) => row.weekStart === "2026-01-05")?.signUps,
    ).toBe(1);
    expect(
      unknownWeek.find((row) => row.weekStart === "2026-01-05")?.conversions,
    ).toBe(0);
    expect(
      preSignup.find((row) => row.weekStart === "2026-01-05")?.conversions,
    ).toBe(0);
    expect(
      stable.every(
        (row) => row.weekStart === "2026-01-05" || row.conversions === 0,
      ),
    ).toBe(true);
  });

  it("counts a paid plan with no first payment as unknown, not a conversion", () => {
    const signedUpAt = "2026-03-02T12:00:00.000Z";
    const outsideWindow = "2025-01-06T00:00:00.000Z";
    const facts = [
      fact({
        signedUpAt,
        paidStartUnknown: true,
        paidStartedAt: "2026-03-10T00:00:00.000Z",
        ownerEmail: "paid-unknown@westara.io",
      }),
      fact({
        signedUpAt,
        paidStartedAt: "2026-03-10T00:00:00.000Z",
        ownerEmail: "known@westara.io",
      }),
      fact({
        signedUpAt: outsideWindow,
        paidStartUnknown: true,
        ownerEmail: "older-payer@westara.io",
      }),
      fact({
        signedUpAt,
        paidStartUnknown: true,
        isDemo: true,
        ownerEmail: "demo-haus@example.com",
      }),
      fact({
        signedUpAt,
        paidStartUnknown: true,
        ownerEmail: "e2e-user@example.com",
      }),
    ];
    const weeks = buildFunnelWeeks(facts, NOW);
    const week = weeks.find((row) => row.weekStart === "2026-03-02");
    expect(week?.signUps).toBe(2);
    expect(week?.conversions).toBe(1);
    expect(countPaidStartUnknown(facts)).toBe(2);
    expect(paidStartUnknownFromCell(true)).toBe(true);
    expect(paidStartUnknownFromCell("t")).toBe(true);
    expect(paidStartUnknownFromCell("false")).toBe(false);
    expect(paidStartUnknownFromCell(null)).toBe(false);

    const query = readFileSync(
      path.join(import.meta.dirname, "funnel-query.ts"),
      "utf8",
    );
    const unknownSql = query.slice(
      query.indexOf("paid_start_unknown_households"),
      query.indexOf("paid_start_unknown_households_end"),
    );
    expect(unknownSql).toContain("hb.first_paid_at IS NULL");
    expect(unknownSql).toContain("saas_pro");
    expect(unknownSql).toContain("saas_family");
    expect(unknownSql).not.toContain("created_at");
    expect(unknownSql.toLowerCase()).not.toMatch(/\bupdate\b/);
    expect(query).toContain("AS stripe_paid_start_unknown");
    expect(query).toContain("countPaidStartUnknown");

    const unknownFlag = sqlPredicate(query, "AS stripe_paid_start_unknown");
    for (const predicate of [unknownFlag, unknownSql]) {
      expect(predicate).toContain("hb.subscription_status = 'active'");
      expect(predicate).not.toContain("past_due");
      expect(predicate).not.toContain("trialing");
      expect(predicate).not.toContain("canceled");
      expect(predicate).not.toContain("unpaid");
      expect(predicate).not.toContain("incomplete");
      expect(predicate).not.toContain("paused");
    }

    const panel = readFileSync(
      path.join(
        import.meta.dirname,
        "../../components/ops/ops-funnel-panel.tsx",
      ),
      "utf8",
    );
    expect(panel).toContain("Paid, start week unknown");
    expect(panel).not.toContain("useTranslations");

    const csv = funnelWeeksToCsv(weeks, { paidStartUnknown: 2 });
    expect(csv).toContain("paid_start_unknown,2");
  });

  it("counts a payment on Day 40 (after the 34-day trial) and churned payers as conversions", () => {
    const signedUpAt = "2026-01-06T00:00:00.000Z";
    const day34 = "2026-02-09T00:00:00.000Z";
    const day40 = "2026-02-15T12:00:00.000Z";
    const day60Churned = "2026-03-07T08:00:00.000Z";
    const weeks = buildFunnelWeeks(
      [
        fact({
          signedUpAt,
          trialUsedAt: signedUpAt,
          paidStartedAt: day34,
          ownerEmail: "in-trial@westara.io",
        }),
        fact({
          signedUpAt,
          trialUsedAt: signedUpAt,
          paidStartedAt: day40,
          ownerEmail: "day40@westara.io",
        }),
        fact({
          signedUpAt,
          trialUsedAt: signedUpAt,
          paidStartedAt: day60Churned,
          ownerEmail: "churned@westara.io",
        }),
      ],
      NOW,
    );
    const week = weeks.find((row) => row.weekStart === "2026-01-05");
    expect(week?.signUps).toBe(3);
    expect(week?.conversions).toBe(3);
  });

  it("attributes import, return, and conversion to the signup week", () => {
    const weeks = buildFunnelWeeks(
      [
        fact({
          signedUpAt: "2026-03-02T23:30:00.000Z",
          locale: "en",
          firstImportAt: "2026-03-20T00:00:00.000Z",
          loginDays: ["2026-03-09"],
          paidStartedAt: "2026-03-10T00:00:00.000Z",
        }),
      ],
      NOW,
    );
    const signupWeek = weeks.find((row) => row.weekStart === "2026-03-02");
    const later = weeks.find((row) => row.weekStart === "2026-03-16");
    expect(berlinCalendarDate(new Date("2026-03-02T23:30:00.000Z"))).toBe(
      "2026-03-03",
    );
    expect(signupWeek?.signUps).toBe(1);
    expect(signupWeek?.firstImports).toBe(1);
    expect(signupWeek?.day7Returns).toBe(1);
    expect(signupWeek?.conversions).toBe(1);
    expect(signupWeek?.signUpsByLocale.en).toBe(1);
    expect(later?.signUps).toBe(0);
  });

  it("drops demo households and fixture emails from every count", () => {
    const signedUpAt = "2026-03-16T08:00:00.000Z";
    const weeks = buildFunnelWeeks(
      [
        fact({
          signedUpAt,
          isDemo: true,
          ownerEmail: "demo-haus@example.com",
          firstImportAt: signedUpAt,
          loginDays: ["2026-03-23"],
          paidStartedAt: signedUpAt,
        }),
        fact({
          signedUpAt,
          ownerEmail: "e2e-user@example.com",
          firstImportAt: signedUpAt,
          loginDays: ["2026-03-23"],
          paidStartedAt: signedUpAt,
        }),
        fact({
          signedUpAt,
          locale: "fr",
          ownerEmail: "real@westara.io",
          firstImportAt: signedUpAt,
          loginDays: ["2026-03-22"],
          paidStartedAt: signedUpAt,
        }),
      ],
      NOW,
    );
    const week = weeks[0];
    expect(week?.signUps).toBe(1);
    expect(week?.firstImports).toBe(1);
    expect(week?.day7Returns).toBe(1);
    expect(week?.conversions).toBe(1);
    expect(week?.signUpsByLocale.fr).toBe(1);
    expect(week?.signUpsByLocale.de).toBe(0);
  });

  it("exports aggregates only, with a blank site column and every locale", () => {
    const weeks = buildFunnelWeeks(
      [fact({ signedUpAt: "2026-03-16T08:00:00.000Z", locale: "de" })],
      NOW,
    );
    const csv = funnelWeeksToCsv(weeks);
    const header = csv.split("\n")[0] ?? "";
    expect(header).not.toMatch(/referrer|email|household/i);
    expect(
      header.startsWith("week,week_start,visits,signup_clicks,sign_ups"),
    ).toBe(true);
    for (const locale of MARKETING_LOCALES) {
      expect(header).toContain(`sign_ups_${locale}`);
    }
    expect(csv).toContain("2026-W12,2026-03-16,,,1,0,0,0");
    expect(JSON.stringify(weeks)).not.toMatch(
      /referrer|ownerEmail|householdId/i,
    );
  });

  it("does not count an account created within 60s of the household", () => {
    const signedUpAt = "2026-03-16T08:00:00.000Z";
    const at = (offsetMs: number) =>
      new Date(Date.parse(signedUpAt) + offsetMs).toISOString();
    expect(FUNNEL_STARTER_ACCOUNT_WINDOW_MS).toBe(60_000);
    expect(accountCreatedAtCountsAsFirstImport(at(0), signedUpAt)).toBe(false);
    expect(accountCreatedAtCountsAsFirstImport(at(59_999), signedUpAt)).toBe(
      false,
    );
    expect(accountCreatedAtCountsAsFirstImport(at(60_000), signedUpAt)).toBe(
      false,
    );
    expect(accountCreatedAtCountsAsFirstImport(at(60_001), signedUpAt)).toBe(
      true,
    );
    expect(accountCreatedAtCountsAsFirstImport(at(-1), signedUpAt)).toBe(false);
    expect(accountCreatedAtCountsAsFirstImport(null, signedUpAt)).toBe(false);

    const query = readFileSync(
      path.join(import.meta.dirname, "funnel-query.ts"),
      "utf8",
    );
    expect(query).toContain(
      "a.created_at > h.created_at + interval '60 seconds'",
    );
  });

  it("guards the funnel page with the platform health permission", () => {
    const page = readFileSync(
      path.join(import.meta.dirname, "../../app/(ops)/ops/funnel/page.tsx"),
      "utf8",
    );
    expect(page).toContain('requireOpsPageAccess("platform:health"');
    expect(page).toContain("paidStartUnknown");
    expect(page).not.toContain("billing:comped");
  });

  it("counts a real total within 7 days of signup, as a share", () => {
    const weeks = buildFunnelWeeks(
      [
        fact({
          signedUpAt: "2026-03-16T08:00:00.000Z",
          firstNetWorthAt: "2026-03-18T08:00:00.000Z",
          ownerEmail: "on-time@westara.io",
        }),
        fact({
          signedUpAt: "2026-03-16T08:00:00.000Z",
          firstNetWorthAt: "2026-03-24T08:00:00.000Z",
          ownerEmail: "day-8@westara.io",
        }),
        fact({
          signedUpAt: "2026-03-01T08:00:00.000Z",
          firstNetWorthAt: "2026-03-03T08:00:00.000Z",
          ownerEmail: "older-week@westara.io",
        }),
      ],
      NOW,
    );
    const current = weeks.find((row) => row.weekStart === "2026-03-16");
    const older = weeks.find((row) => row.weekStart === "2026-02-23");
    expect(current?.signUps).toBe(2);
    expect(current?.firstNetWorth7d).toBe(1);
    expect(current?.firstNetWorthRate).toBe(0.5);
    expect(older?.signUps).toBe(1);
    expect(older?.firstNetWorth7d).toBe(1);
    expect(older?.firstNetWorthRate).toBe(1);

    const cohort = countFirstNetWorthCohort(
      [
        fact({
          signedUpAt: "2026-03-16T08:00:00.000Z",
          firstNetWorthAt: "2026-03-18T08:00:00.000Z",
        }),
        fact({
          signedUpAt: "2026-03-01T08:00:00.000Z",
          firstNetWorthAt: "2026-03-03T08:00:00.000Z",
        }),
        fact({
          signedUpAt: "2026-03-12T08:00:00.000Z",
          firstNetWorthAt: "2026-03-20T08:00:01.000Z",
        }),
      ],
      NOW,
    );
    expect(cohort).toEqual({ signUps: 2, reached: 1 });

    const query = readFileSync(
      path.join(import.meta.dirname, "funnel-query.ts"),
      "utf8",
    );
    expect(query).toContain("AS first_real_book_at");
    const realBookSql = query.slice(
      query.indexOf("-- first_real_book_at"),
      query.indexOf("AS first_real_book_at"),
    );
    expect(realBookSql).toContain("bt.amount <> 0");
    expect(realBookSql).not.toContain("bt.payee");
    expect(realBookSql).not.toContain("bt.amount,");
    expect(realBookSql).toContain("hld.quantity <> 0");
    expect(realBookSql).toContain("a.created_at");
    expect(realBookSql).not.toContain("a.updated_at");
    expect(query).toContain("AS first_net_worth_at");
    const netWorthSql = query.slice(
      query.indexOf("-- first_net_worth_at"),
      query.indexOf("AS first_net_worth_at"),
    );
    expect(netWorthSql).not.toContain("market_value");
    expect(netWorthSql).toContain("hld.quantity <> 0");
    expect(netWorthSql).not.toMatch(/select\s+a\.your_value/i);

    const panel = readFileSync(
      path.join(
        import.meta.dirname,
        "../../components/ops/ops-funnel-panel.tsx",
      ),
      "utf8",
    );
    expect(panel).toContain("Net worth, 7 days");
    expect(panel).toContain("First number, same day");
    expect(panel).toContain("Median minutes");
  });

  it("counts a same-day first number and the median minutes", () => {
    const signedUpAt = "2026-03-16T08:00:00.000Z";
    const onboardedAt = "2026-03-16T09:00:00.000Z";
    const weeks = buildFunnelWeeks(
      [
        fact({
          signedUpAt,
          onboardingCompletedAt: onboardedAt,
          firstRealBookAt: "2026-03-16T09:20:00.000Z",
        }),
        fact({
          signedUpAt,
          ownerEmail: "late@westara.io",
          onboardingCompletedAt: onboardedAt,
          firstRealBookAt: "2026-03-17T09:00:00.000Z",
        }),
        fact({
          signedUpAt,
          ownerEmail: "none@westara.io",
        }),
      ],
      NOW,
    );
    const week = weeks.find((row) => row.weekStart === "2026-03-16");
    expect(week?.signUps).toBe(3);
    expect(week?.firstSessionRealBookRate).toBeCloseTo(1 / 3);
    expect(week?.medianMinutesToRealBook).toBe(Math.round((20 + 1440) / 2));
  });

  it("stores only household id and day in the login-day migration", () => {
    const sql = readFileSync(
      path.join(
        import.meta.dirname,
        "../../db/migrations/0139_household_login_days.sql",
      ),
      "utf8",
    );
    const table = sql.slice(sql.indexOf("CREATE TABLE"));
    expect(table).toContain("household_id");
    expect(table).toContain('"day" date');
    expect(table.toLowerCase()).not.toMatch(
      /email|referrer|session_token|ip_address/,
    );
  });

  it("counts trial starts per week and keeps them in the CSV", () => {
    const weeks = buildFunnelWeeks(
      [
        fact({
          signedUpAt: "2026-03-16T08:00:00.000Z",
          trialUsedAt: "2026-03-16T08:00:05.000Z",
          ownerEmail: "trial@westara.io",
        }),
        fact({
          signedUpAt: "2026-03-16T09:00:00.000Z",
          trialUsedAt: null,
          ownerEmail: "free@westara.io",
        }),
      ],
      NOW,
    );
    expect(weeks[0]?.signUps).toBe(2);
    expect(weeks[0]?.trialStarts).toBe(1);
    const csv = funnelWeeksToCsv(weeks);
    expect(csv.split("\n")[0]).toContain("trial_starts");
    const pulse = summarizeWeeklyFunnelPulse(weeks);
    expect(pulse.current?.trialStarts).toBe(1);
    expect(pulse.previous?.trialStarts).toBe(0);
  });

  it("aggregates rolling attribution by source, campaign, and ref without PII", () => {
    const report = buildFunnelAttribution(
      [
        fact({
          signedUpAt: "2026-03-16T08:00:00.000Z",
          utmSource: "X",
          utmCampaign: "Morning",
          refCode: "Partner-1",
          trialUsedAt: "2026-03-16T08:01:00.000Z",
          firstImportAt: "2026-03-16T09:00:00.000Z",
          loginDays: ["2026-03-23"],
          paidStartedAt: "2026-03-20T00:00:00.000Z",
          ownerEmail: "x1@westara.io",
        }),
        fact({
          signedUpAt: "2026-03-15T08:00:00.000Z",
          utmSource: "bad@example.com",
          utmCampaign: "bad@example.com",
          refCode: null,
          ownerEmail: "direct@westara.io",
        }),
        fact({
          signedUpAt: "2026-01-01T08:00:00.000Z",
          utmSource: "youtube",
          utmCampaign: "privacy",
          ownerEmail: "old@westara.io",
        }),
        fact({
          signedUpAt: "2026-03-16T08:00:00.000Z",
          utmSource: "x",
          utmCampaign: "morning",
          isDemo: true,
          ownerEmail: "demo-haus@example.com",
        }),
      ],
      NOW,
      28,
    );
    expect(report.totalSignUps).toBe(2);
    expect(report.bySource).toEqual([
      {
        key: "x",
        signUps: 1,
        trialStarts: 1,
        firstImports: 1,
        day7Returns: 1,
        conversions: 1,
      },
      {
        key: "direct",
        signUps: 1,
        trialStarts: 0,
        firstImports: 0,
        day7Returns: 0,
        conversions: 0,
      },
    ]);
    expect(report.byCampaign).toEqual([
      {
        key: "morning",
        signUps: 1,
        trialStarts: 1,
        firstImports: 1,
        day7Returns: 1,
        conversions: 1,
      },
    ]);
    expect(report.byRef).toEqual([
      {
        key: "partner-1",
        signUps: 1,
        trialStarts: 1,
        firstImports: 1,
        day7Returns: 1,
        conversions: 1,
      },
    ]);
  });
});
