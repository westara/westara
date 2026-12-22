import { describe, expect, it } from "vitest";

import { isOpsSurfacePath } from "@/lib/ops/ops-surface-paths-shared";

describe("isOpsSurfacePath", () => {
  it("matches ops pages, login, MFA, and API", () => {
    expect(isOpsSurfacePath("/ops")).toBe(true);
    expect(isOpsSurfacePath("/ops/search")).toBe(true);
    expect(isOpsSurfacePath("/ops/login")).toBe(true);
    expect(isOpsSurfacePath("/ops/mfa")).toBe(true);
    expect(isOpsSurfacePath("/api/ops/tenants")).toBe(true);
  });

  it("does not match look-alike prefixes", () => {
    expect(isOpsSurfacePath("/opsx")).toBe(false);
    expect(isOpsSurfacePath("/api/opsx")).toBe(false);
    expect(isOpsSurfacePath("/press")).toBe(false);
  });

  it("does not match captain routes", () => {
    expect(isOpsSurfacePath("/bridge")).toBe(false);
    expect(isOpsSurfacePath("/login")).toBe(false);
    expect(isOpsSurfacePath("/api/health")).toBe(false);
    expect(isOpsSurfacePath("/api/health/live")).toBe(false);
  });
});
