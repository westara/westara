import { describe, expect, it } from "vitest";

import { resolveOpsHomePath } from "@/lib/ops/ops-home-redirect-shared";

describe("resolveOpsHomePath", () => {
  it("lands all staff roles on the monitoring cockpit", () => {
    expect(resolveOpsHomePath(["support"])).toBe("/ops");
    expect(resolveOpsHomePath(["billing"])).toBe("/ops");
    expect(resolveOpsHomePath(["platform"])).toBe("/ops");
    expect(resolveOpsHomePath(["super_admin"])).toBe("/ops");
  });

  it("falls back to bridge without ops access", () => {
    expect(resolveOpsHomePath([])).toBe("/bridge");
  });
});
