import { describe, expect, it } from "vitest";

import { turnstileGateFailureCopy } from "@/lib/auth/turnstile-shared";

describe("turnstileGateFailureCopy", () => {
  it("503 → unavailable (retry), not challenge failed", () => {
    expect(turnstileGateFailureCopy(503)).toBe("unavailable");
  });
  it.each([400, 403, 500])("%s → failed", (status) => {
    expect(turnstileGateFailureCopy(status)).toBe("failed");
  });
});
