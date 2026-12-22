import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchDeploymentRuntime } from "@/lib/deployment/runtime-client";

describe("fetchDeploymentRuntime", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns runtime when turnstileEnforced is a boolean", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          runtime: {
            mode: "saas",
            turnstileEnforced: false,
            registrationEnabled: true,
          },
        }),
      })),
    );
    const runtime = await fetchDeploymentRuntime();
    expect(runtime?.turnstileEnforced).toBe(false);
  });

  it("returns null when the payload omits turnstileEnforced", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ runtime: { mode: "saas" } }),
      })),
    );
    await expect(fetchDeploymentRuntime()).resolves.toBeNull();
  });
});
