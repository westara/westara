import { describe, expect, it } from "vitest";

import { assessHealthTenOfTen } from "@/lib/captain/core/health-smoke-shared";

describe("health-smoke-shared", () => {
  it("passes a 10/10 payload", () => {
    const result = assessHealthTenOfTen({
      db: "ok",
      env: { ok: true, errors: [] },
      databaseRole: "captain_app",
      migrations: { ok: true },
      stale: false,
    });
    expect(result.ok).toBe(true);
  });

  it("surfaces migration and stale failures", () => {
    const result = assessHealthTenOfTen({
      db: "ok",
      env: { ok: true },
      databaseRole: "captain_app",
      migrations: { ok: false },
      stale: true,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failures.join(" ")).toMatch(/migrations/);
      expect(result.failures.join(" ")).toMatch(/stale/);
    }
  });
});
