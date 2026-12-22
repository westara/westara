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

import { generateStockIntelligence } from "@/lib/captain/ai/ai-intelligence-stock";
import { runWatchlistPulseCron } from "@/lib/captain/radar/watchlist-pulse-cron";
import { EntitlementError } from "@/lib/entitlements/access";

beforeEach(() => {
  vi.mocked(generateStockIntelligence).mockReset();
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
});
