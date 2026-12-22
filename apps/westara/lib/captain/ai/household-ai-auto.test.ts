import { beforeEach, describe, expect, it, vi } from "vitest";

const orderBy = vi.fn();
const where = vi.fn(() => ({ orderBy }));
const innerJoin = vi.fn(() => ({ where }));
const from = vi.fn(() => ({ innerJoin }));
const select = vi.fn(() => ({ from }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  withOwnerDb: vi.fn(async (fn: (db: { select: typeof select }) => unknown) =>
    fn({ select }),
  ),
}));
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import {
  HOUSEHOLD_AI_AUTO_SKIP_EVENT,
  skipHouseholdAutomaticAi,
} from "@/lib/captain/ai/household-ai-auto";
import { logger } from "@/lib/logger";

beforeEach(() => {
  orderBy.mockReset();
  vi.mocked(logger.info).mockClear();
  vi.mocked(logger.error).mockClear();
});

function row(
  disabled: boolean,
  ownerId: string,
  joinedAt: string,
): { disabled: boolean; ownerId: string; joinedAt: Date } {
  return { disabled, ownerId, joinedAt: new Date(joinedAt) };
}

describe("skipHouseholdAutomaticAi", () => {
  it("logs one skip line when the household flag is on", async () => {
    orderBy.mockResolvedValue([row(true, "user-1", "2026-01-01")]);
    await expect(skipHouseholdAutomaticAi("user-1")).resolves.toBe(true);
    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.info).toHaveBeenCalledWith(HOUSEHOLD_AI_AUTO_SKIP_EVENT, {
      userId: "user-1",
    });
    expect(HOUSEHOLD_AI_AUTO_SKIP_EVENT).toBe(
      "skipped: household ai_auto_disabled",
    );
  });

  it("does not log when automatic AI is still allowed", async () => {
    orderBy.mockResolvedValue([row(false, "user-1", "2026-01-01")]);
    await expect(skipHouseholdAutomaticAi("user-1")).resolves.toBe(false);
    expect(logger.info).not.toHaveBeenCalled();
  });

  it("honours the shared book ahead of a personal shell", async () => {
    orderBy.mockResolvedValue([
      row(false, "user-1", "2026-09-02"),
      row(true, "family-owner", "2026-08-01"),
    ]);
    await expect(skipHouseholdAutomaticAi("user-1")).resolves.toBe(true);
    expect(logger.info).toHaveBeenCalledWith(HOUSEHOLD_AI_AUTO_SKIP_EVENT, {
      userId: "user-1",
    });
  });

  it("does not let a flagged personal shell block the shared book", async () => {
    orderBy.mockResolvedValue([
      row(true, "user-1", "2026-09-02"),
      row(false, "family-owner", "2026-08-01"),
    ]);
    await expect(skipHouseholdAutomaticAi("user-1")).resolves.toBe(false);
    expect(logger.info).not.toHaveBeenCalled();
  });

  it("skips automatic AI for an is_demo household", async () => {
    orderBy.mockResolvedValue([
      { ...row(false, "user-1", "2026-01-01"), isDemo: true },
    ]);
    await expect(skipHouseholdAutomaticAi("user-1")).resolves.toBe(true);
    expect(logger.info).toHaveBeenCalledWith(HOUSEHOLD_AI_AUTO_SKIP_EVENT, {
      userId: "user-1",
    });
  });

  it("skips the model when the flag cannot be read", async () => {
    orderBy.mockRejectedValue(new Error("db down"));
    await expect(skipHouseholdAutomaticAi("user-1")).resolves.toBe(true);
    expect(logger.info).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith("household_ai_auto.read_failed", {
      userId: "user-1",
      message: "db down",
    });
  });
});
