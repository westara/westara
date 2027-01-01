import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/captain/ai/ai-assistant", () => ({
  isXaiConfiguredForUser: vi.fn(async () => true),
}));
vi.mock("@/lib/captain/ai/ai-intelligence-stock", () => ({
  generateStockIntelligence: vi.fn(),
}));
vi.mock("@/lib/captain/profile/user-settings", () => ({
  getUserLocale: vi.fn(async () => "en"),
}));
vi.mock("@/lib/db/cron-queries", () => ({
  listWatchlistPulseCandidates: vi.fn(async () => []),
}));
vi.mock("@/lib/captain/radar/watchlist-pulse-cron-shared", () => ({
  planWatchlistPulseCronBatches: () => [
    { userId: "u1", symbols: ["AAPL"] },
    { userId: "u2", symbols: ["MSFT"] },
  ],
}));
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/lib/captain/ai/household-ai-auto", () => ({
  skipHouseholdAutomaticAi: vi.fn(async () => false),
}));
vi.mock("@/lib/captain/ai/ai-auto-insights-gate", () => ({
  skipAutomaticAiInsights: vi.fn(async () => false),
}));
vi.mock("@/lib/captain/radar/radar-preview-access", () => ({
  canAccessRadarPreviewServer: vi.fn(async () => true),
}));

import { skipAutomaticAiInsights } from "@/lib/captain/ai/ai-auto-insights-gate";
import { generateStockIntelligence } from "@/lib/captain/ai/ai-intelligence-stock";
import { canAccessRadarPreviewServer } from "@/lib/captain/radar/radar-preview-access";
import { runWatchlistPulseCron } from "@/lib/captain/radar/watchlist-pulse-cron";
import { EntitlementError } from "@/lib/entitlements/access";

beforeEach(() => {
  vi.mocked(generateStockIntelligence).mockReset();
  vi.mocked(skipAutomaticAiInsights).mockReset();
  vi.mocked(skipAutomaticAiInsights).mockResolvedValue(false);
  vi.mocked(canAccessRadarPreviewServer).mockReset();
  vi.mocked(canAccessRadarPreviewServer).mockResolvedValue(true);
});

describe("runWatchlistPulseCron", () => {
  it("counts a reservation refusal as a budget skip, not a failure", async () => {
    vi.mocked(generateStockIntelligence)
      .mockRejectedValueOnce(
        new EntitlementError("AI_MONTHLY_LIMIT_REACHED", "used up"),
      )
      .mockResolvedValueOnce([{ source: "grok" }] as never);
    const summary = await runWatchlistPulseCron();
    expect(summary).toMatchObject({
      skippedBudget: 1,
      failed: 0,
      pulsedUsers: 1,
      symbolsPulsed: 1,
    });
  });

  it("counts other errors as failures", async () => {
    vi.mocked(generateStockIntelligence).mockRejectedValue(
      new Error("xai 503"),
    );
    const summary = await runWatchlistPulseCron();
    expect(summary).toMatchObject({ skippedBudget: 0, failed: 2 });
  });

  it("pulses staff only until Radar launches", async () => {
    vi.mocked(canAccessRadarPreviewServer).mockImplementation(
      async (id) => id === "u1",
    );
    vi.mocked(generateStockIntelligence).mockResolvedValue([
      { source: "grok" },
    ] as never);
    const summary = await runWatchlistPulseCron();
    expect(generateStockIntelligence).toHaveBeenCalledTimes(1);
    expect(vi.mocked(generateStockIntelligence).mock.calls[0]?.[0]).toBe("u1");
    expect(summary).toMatchObject({ pulsedUsers: 1, skippedNotStaff: 1 });
  });

  it("treats a failed staff lookup as not staff", async () => {
    vi.mocked(canAccessRadarPreviewServer).mockResolvedValue(false);
    const summary = await runWatchlistPulseCron();
    expect(generateStockIntelligence).not.toHaveBeenCalled();
    expect(summary.skippedNotStaff).toBe(2);
  });

  it("checks staff before the no-AI gate", async () => {
    vi.mocked(canAccessRadarPreviewServer).mockResolvedValue(false);
    await runWatchlistPulseCron();
    expect(skipAutomaticAiInsights).not.toHaveBeenCalled();
  });

  it("skips a staff user who opted out of automatic AI", async () => {
    vi.mocked(skipAutomaticAiInsights).mockImplementation(
      async (scope) => scope.actorUserId === "u1",
    );
    vi.mocked(generateStockIntelligence).mockResolvedValue([
      { source: "grok" },
    ] as never);
    const summary = await runWatchlistPulseCron();
    expect(generateStockIntelligence).toHaveBeenCalledTimes(1);
    expect(vi.mocked(generateStockIntelligence).mock.calls[0]?.[0]).toBe("u2");
    expect(summary.skippedAiAutoDisabled).toBe(1);
    expect(skipAutomaticAiInsights).toHaveBeenCalledWith({
      actorUserId: "u1",
      filterUserIds: ["u1"],
    });
  });
});
