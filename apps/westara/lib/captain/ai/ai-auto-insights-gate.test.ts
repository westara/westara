import { beforeEach, describe, expect, it, vi } from "vitest";

const where = vi.fn();
const from = vi.fn(() => ({ where }));
const select = vi.fn(() => ({ from }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  withOwnerDb: vi.fn(async (fn: (db: { select: typeof select }) => unknown) =>
    fn({ select }),
  ),
}));
vi.mock("@/lib/captain/ai/household-ai-auto", () => ({
  skipHouseholdAutomaticAi: vi.fn(async () => false),
}));
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { skipAutomaticAiInsights } from "@/lib/captain/ai/ai-auto-insights-gate";
import { AI_AUTO_INSIGHTS_SKIP_EVENT } from "@/lib/captain/ai/ai-auto-insights-gate-shared";
import { skipHouseholdAutomaticAi } from "@/lib/captain/ai/household-ai-auto";
import { logger } from "@/lib/logger";

const MARA = "user-mara";
const TOM = "user-tom";

beforeEach(() => {
  where.mockReset();
  select.mockClear();
  vi.mocked(skipHouseholdAutomaticAi).mockResolvedValue(false);
  vi.mocked(logger.info).mockClear();
  vi.mocked(logger.error).mockClear();
});

describe("skipAutomaticAiInsights", () => {
  it("fails closed on a read error with one error line and no data", async () => {
    where.mockRejectedValue(new Error("connection reset"));
    await expect(
      skipAutomaticAiInsights({ actorUserId: MARA, filterUserIds: [MARA] }),
    ).resolves.toBe(true);
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith("ai_auto_insights.read_failed", {
      userId: MARA,
    });
  });

  it("lets the household switch win without reading member flags", async () => {
    vi.mocked(skipHouseholdAutomaticAi).mockResolvedValue(true);
    await expect(
      skipAutomaticAiInsights({ actorUserId: MARA, filterUserIds: [MARA] }),
    ).resolves.toBe(true);
    expect(select).not.toHaveBeenCalled();
  });

  it("selects only user id and flag and skips when a member in scope objected", async () => {
    where.mockResolvedValue([
      { userId: MARA, off: false },
      { userId: TOM, off: true },
    ]);
    await expect(
      skipAutomaticAiInsights({
        actorUserId: MARA,
        filterUserIds: [MARA, TOM],
      }),
    ).resolves.toBe(true);
    const projection = (select.mock.calls[0] as unknown[])[0] as object;
    expect(Object.keys(projection).sort()).toEqual(["off", "userId"]);
    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.info).toHaveBeenCalledWith(AI_AUTO_INSIGHTS_SKIP_EVENT, {
      userId: MARA,
    });
  });

  it("does not skip when nobody in scope objected", async () => {
    where.mockResolvedValue([{ userId: MARA, off: false }]);
    await expect(
      skipAutomaticAiInsights({ actorUserId: MARA, filterUserIds: [MARA] }),
    ).resolves.toBe(false);
    expect(logger.info).not.toHaveBeenCalled();
  });
});
