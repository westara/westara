import { describe, expect, it, vi } from "vitest";

import { withStatementTimeoutRetry } from "./statement-timeout-retry";

function timeoutError(): Error {
  return Object.assign(
    new Error("canceling statement due to statement timeout"),
    {
      code: "57014",
    },
  );
}

describe("withStatementTimeoutRetry", () => {
  it("retries a statement timeout and then returns", async () => {
    const sleep = vi.fn(async () => {});
    let calls = 0;
    const result = await withStatementTimeoutRetry(
      async () => {
        calls += 1;
        if (calls < 3) throw timeoutError();
        return "ok";
      },
      { label: "budget.rollup.update", sleep },
    );
    expect(result).toBe("ok");
    expect(calls).toBe(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("does not retry a unique violation", async () => {
    const sleep = vi.fn(async () => {});
    const unique = Object.assign(new Error("duplicate key"), { code: "23505" });
    await expect(
      withStatementTimeoutRetry(
        async () => {
          throw unique;
        },
        { label: "budget.rollup.update", sleep },
      ),
    ).rejects.toBe(unique);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("stops after three statement timeouts", async () => {
    const sleep = vi.fn(async () => {});
    let calls = 0;
    await expect(
      withStatementTimeoutRetry(
        async () => {
          calls += 1;
          throw timeoutError();
        },
        { label: "budget.rollup.update", sleep },
      ),
    ).rejects.toMatchObject({ code: "57014" });
    expect(calls).toBe(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });
});
