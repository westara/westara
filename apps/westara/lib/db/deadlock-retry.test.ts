import { describe, expect, it, vi } from "vitest";

import { withDeadlockRetry } from "@/lib/db/deadlock-retry";

describe("withDeadlockRetry", () => {
  it("retries on Postgres deadlock and eventually succeeds", async () => {
    const fn = vi
      .fn()
      .mockRejectedValueOnce({ cause: { code: "40P01" } })
      .mockResolvedValueOnce("ok");

    await expect(withDeadlockRetry(fn, 3)).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("rethrows non-deadlock errors immediately", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("boom"));
    await expect(withDeadlockRetry(fn, 3)).rejects.toThrow("boom");
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
