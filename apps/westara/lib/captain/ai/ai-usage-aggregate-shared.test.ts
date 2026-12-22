import { describe, expect, it } from "vitest";

import { aggregateAiUsageReport } from "@/lib/captain/ai/ai-usage-aggregate-shared";

describe("aggregateAiUsageReport", () => {
  it("rolls up audit rows by household and sorts by credits", () => {
    const generatedAt = new Date("2026-07-01T12:00:00.000Z");

    const report = aggregateAiUsageReport({
      windowDays: 30,
      platformGrokEnabled: false,
      generatedAt,
      households: [
        {
          id: "hh-a",
          name: "Alpha family",
          ownerId: "user-a",
          planId: "saas_pro",
        },
        {
          id: "hh-b",
          name: "Beta family",
          ownerId: "user-b",
          planId: "saas_family",
        },
      ],
      memberships: [{ userId: "user-a-member", householdId: "hh-a" }],
      auditRows: [
        {
          userId: "user-a",
          metadata: {
            task: "chat",
            model: "grok-4.20-non-reasoning",
            estimatedCredits: 1,
          },
          createdAt: new Date("2026-07-02T10:00:00.000Z"),
        },
        {
          userId: "user-a-member",
          metadata: {
            task: "stock_intelligence",
            model: "grok-4-heavy",
            estimatedCredits: 5,
          },
          createdAt: new Date("2026-07-03T10:00:00.000Z"),
        },
        {
          userId: "user-b",
          metadata: {
            task: "insights",
            model: "grok-4.20-non-reasoning",
            estimatedCredits: 1,
          },
          createdAt: new Date("2026-07-04T10:00:00.000Z"),
        },
      ],
    });

    expect(report.totals.messages).toBe(3);
    expect(report.totals.estimatedCredits).toBe(7);
    expect(report.households[0]?.householdName).toBe("Alpha family");
    expect(report.households[0]?.estimatedCredits).toBe(6);
    expect(report.households[0]?.byTask.stock_intelligence).toBe(1);
    expect(report.households[1]?.estimatedCredits).toBe(1);
  });

  it("ignores users without a household mapping", () => {
    const report = aggregateAiUsageReport({
      windowDays: 7,
      platformGrokEnabled: true,
      generatedAt: new Date(),
      households: [
        { id: "hh-a", name: "Alpha", ownerId: "user-a", planId: "saas_pro" },
      ],
      memberships: [],
      auditRows: [
        {
          userId: "orphan-user",
          metadata: {
            task: "chat",
            model: "grok-4.20-non-reasoning",
            estimatedCredits: 1,
          },
          createdAt: new Date(),
        },
      ],
    });

    expect(report.totals.messages).toBe(1);
    expect(report.totals.unmappedMessages).toBe(1);
    expect(report.households).toHaveLength(0);
  });

  it("aggregates platform task and token telemetry", () => {
    const report = aggregateAiUsageReport({
      windowDays: 7,
      platformGrokEnabled: true,
      generatedAt: new Date(),
      households: [
        { id: "hh-a", name: "Alpha", ownerId: "user-a", planId: "saas_pro" },
      ],
      memberships: [],
      auditRows: [
        {
          userId: "user-a",
          metadata: {
            task: "chat",
            model: "grok-4.20-non-reasoning",
            estimatedCredits: 1,
            promptTokens: 1200,
            completionTokens: 300,
            latencyMs: 1800,
          },
          createdAt: new Date(),
        },
      ],
    });

    expect(report.totals.byTask.chat).toBe(1);
    expect(report.totals.byModel["grok-4.20-non-reasoning"]).toBe(1);
    expect(report.totals.promptTokens).toBe(1200);
    expect(report.totals.avgLatencyMs).toBe(1800);
  });

  it("aggregates failures, daily rollup, and key source", () => {
    const report = aggregateAiUsageReport({
      windowDays: 7,
      platformGrokEnabled: true,
      generatedAt: new Date("2026-07-05T12:00:00.000Z"),
      households: [
        { id: "hh-a", name: "Alpha", ownerId: "user-a", planId: "saas_pro" },
      ],
      memberships: [],
      auditRows: [
        {
          userId: "user-a",
          action: "ai_chat",
          metadata: {
            task: "chat",
            model: "grok-4.20-non-reasoning",
            estimatedCredits: 1,
            keySource: "env",
          },
          createdAt: new Date("2026-07-03T10:00:00.000Z"),
        },
        {
          userId: "user-a",
          action: "ai_chat",
          metadata: {
            task: "insights",
            model: "grok-4.20-non-reasoning",
            estimatedCredits: 1,
            keySource: "user",
          },
          createdAt: new Date("2026-07-03T18:00:00.000Z"),
        },
        {
          userId: "user-a",
          action: "ai_chat_failed",
          metadata: {
            task: "chat",
            model: "grok-4.20-non-reasoning",
            errorKind: "rate_limit",
          },
          createdAt: new Date("2026-07-04T10:00:00.000Z"),
        },
      ],
    });

    expect(report.totals.messages).toBe(2);
    expect(report.totals.failures).toBe(1);
    expect(report.totals.failureRate).toBeCloseTo(1 / 3, 3);
    expect(report.totals.byKeySource.env).toBe(1);
    expect(report.totals.byKeySource.user).toBe(1);
    expect(report.totals.byErrorKind.rate_limit).toBe(1);
    expect(report.totals.failuresByTask.chat).toBe(1);
    expect(report.dailyRollup).toEqual([
      {
        day: "2026-07-03",
        messages: 2,
        estimatedCredits: 2,
        failures: 0,
      },
      {
        day: "2026-07-04",
        messages: 0,
        estimatedCredits: 0,
        failures: 1,
      },
    ]);
  });

  it("counts soft-fail usage rows", () => {
    const report = aggregateAiUsageReport({
      windowDays: 7,
      platformGrokEnabled: true,
      generatedAt: new Date(),
      households: [
        { id: "hh-a", name: "Alpha", ownerId: "user-a", planId: "saas_pro" },
      ],
      memberships: [],
      auditRows: [
        {
          userId: "user-a",
          action: "ai_chat",
          metadata: {
            task: "insights",
            model: "grok-4.20-non-reasoning",
            estimatedCredits: 1,
            softFail: true,
          },
          createdAt: new Date("2026-07-03T10:00:00.000Z"),
        },
        {
          userId: "user-a",
          action: "ai_chat",
          metadata: {
            task: "chat",
            model: "grok-4.20-non-reasoning",
            estimatedCredits: 1,
          },
          createdAt: new Date("2026-07-03T11:00:00.000Z"),
        },
      ],
    });

    expect(report.totals.softFails).toBe(1);
    expect(report.totals.messages).toBe(2);
  });
});
