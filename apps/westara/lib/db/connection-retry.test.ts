import { afterEach, describe, expect, it, vi } from "vitest";

import { logger } from "@/lib/logger";

import { withDbConnectionRetry } from "./connection-retry";

describe("withDbConnectionRetry", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns first success without retry", async () => {
    const onRetry = vi.fn();
    const result = await withDbConnectionRetry(async () => 42, {
      label: "test",
      onRetry,
    });
    expect(result).toBe(42);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it("retries once on Neon 08P01 then succeeds", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const onRetry = vi.fn();
    let calls = 0;
    const result = await withDbConnectionRetry(
      async () => {
        calls += 1;
        if (calls === 1) {
          throw Object.assign(new Error("server conn crashed?"), {
            code: "08P01",
          });
        }
        return "ok";
      },
      { label: "withUserDb", onRetry },
    );
    expect(result).toBe("ok");
    expect(calls).toBe(2);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      "db.connection_retry",
      expect.objectContaining({ label: "withUserDb", attempt: 1 }),
    );
  });

  it("does not retry non-connection errors", async () => {
    const onRetry = vi.fn();
    await expect(
      withDbConnectionRetry(
        async () => {
          throw new Error("syntax error at or near SELECT");
        },
        { label: "test", onRetry },
      ),
    ).rejects.toThrow(/syntax error/);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it("rethrows after exhausting retries", async () => {
    const onRetry = vi.fn();
    await expect(
      withDbConnectionRetry(
        async () => {
          throw Object.assign(new Error("server conn crashed?"), {
            code: "08P01",
          });
        },
        { label: "test", onRetry, maxAttempts: 2 },
      ),
    ).rejects.toThrow(/server conn crashed/);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("does not replay an uncoded Failed query wrapper", async () => {
    const onRetry = vi.fn();
    let calls = 0;
    await expect(
      withDbConnectionRetry(
        async () => {
          calls += 1;
          throw new Error("Failed query: insert into t values ($1)");
        },
        { label: "test", onRetry },
      ),
    ).rejects.toThrow(/Failed query/);
    expect(calls).toBe(1);
    expect(onRetry).not.toHaveBeenCalled();
  });
});
