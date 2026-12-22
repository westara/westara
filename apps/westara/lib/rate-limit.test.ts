import { describe, expect, it, vi } from "vitest";

import {
  isRateLimitExceededError,
  RateLimitExceededError,
} from "@/lib/rate-limit";

describe("RateLimitExceededError", () => {
  it("exposes max and window metadata", () => {
    const err = new RateLimitExceededError(5, 3_600_000);
    expect(err.max).toBe(5);
    expect(err.windowMs).toBe(3_600_000);
    expect(err.message).toContain("Rate limit reached");
  });

  it("is detected by isRateLimitExceededError", () => {
    expect(
      isRateLimitExceededError(new RateLimitExceededError(1, 60_000)),
    ).toBe(true);
    expect(isRateLimitExceededError(new Error("Rate limit reached"))).toBe(
      false,
    );
  });
});

describe("import_workbook limit stays 5 per hour", () => {
  it("keeps max 5 / 60 min", async () => {
    const { RATE_LIMITS } = await import("@/lib/rate-limit");
    expect(RATE_LIMITS.import_workbook).toEqual({
      max: 5,
      windowMs: 3_600_000,
    });
  });

  it("allows 5 separate uploads and blocks the 6th (a batch counts once)", async () => {
    vi.resetModules();
    let rowCount = 0;
    vi.doMock("@/lib/db", () => ({
      withUserDb: async (_u: string, fn: (db: unknown) => unknown) =>
        fn({
          transaction: async (cb: (tx: unknown) => unknown) =>
            cb({
              select: () => ({
                from: () => ({
                  where: async () =>
                    Array.from({ length: rowCount }, (_, i) => ({ id: i })),
                }),
              }),
              insert: () => ({
                values: async () => {
                  rowCount += 1;
                },
              }),
            }),
        }),
    }));
    vi.doMock("@/lib/db/domain-schema", () => ({
      auditLog: { id: "id", userId: "u", action: "a", createdAt: "c" },
    }));
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("E2E_SKIP_RATE_LIMITS", "false");
    const { consumeUserRateLimit, isRateLimitExceededError } = await import(
      "@/lib/rate-limit"
    );
    for (let i = 0; i < 5; i++) {
      await consumeUserRateLimit("u1", "import_workbook");
    }
    await expect(
      consumeUserRateLimit("u1", "import_workbook"),
    ).rejects.toSatisfy(isRateLimitExceededError);
    vi.unstubAllEnvs();
    vi.doUnmock("@/lib/db");
    vi.doUnmock("@/lib/db/domain-schema");
  });
});
