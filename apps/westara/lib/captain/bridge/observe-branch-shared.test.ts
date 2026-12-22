import { describe, expect, it } from "vitest";

import { observeBranch } from "@/lib/captain/bridge/observe-branch-shared";

describe("observeBranch", () => {
  it("still rejects so the caller can handle PROFILE_NOT_FOUND", async () => {
    const err = new Error("PROFILE_NOT_FOUND");
    await expect(observeBranch(Promise.reject(err))).rejects.toBe(err);
  });

  it("does not leave a dependent promise unhandled when its source rejects", async () => {
    const unhandled: string[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason instanceof Error ? reason.message : String(reason));
    };
    process.on("unhandledRejection", onUnhandled);
    try {
      const morning = Promise.reject(new Error("PROFILE_NOT_FOUND"));
      const derived = observeBranch(morning.then(() => "later"));
      await expect(morning).rejects.toThrow("PROFILE_NOT_FOUND");
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(unhandled).toEqual([]);
      await expect(derived).rejects.toThrow("PROFILE_NOT_FOUND");
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});
