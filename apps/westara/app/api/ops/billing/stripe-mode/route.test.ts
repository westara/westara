import { beforeEach, describe, expect, it, vi } from "vitest";

const guard = vi.fn();
const admin = vi.fn();
const setMode = vi.fn();
const audit = vi.fn();
const ensure = vi.fn();
const stripeModeState = vi.hoisted(() => ({
  mode: "live" as "live" | "sandbox" | "missing",
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ops/saas-ops-guard", () => ({
  requireOpsApiAccess: () => guard(),
  requireSuperAdminApiAccess: () => admin(),
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  ensurePlatformRuntimeSettingsLoaded: () => ensure(),
  setStripeAccountMode: (...args: unknown[]) => setMode(...args),
}));
vi.mock("@/lib/ops/operator-audit", () => ({
  recordOperatorAudit: (...args: unknown[]) => audit(...args),
}));
vi.mock("@/lib/billing/stripe-mode", () => {
  class StripeModeConfigError extends Error {}
  class StripeModeNotConfiguredError extends Error {
    readonly code = "STRIPE_MODE_NOT_CONFIGURED";
  }
  return {
    readStripeAccountMode: () => {
      if (stripeModeState.mode === "missing") {
        throw new StripeModeNotConfiguredError();
      }
      return stripeModeState.mode;
    },
    getStripeMode: () => {
      throw new StripeModeConfigError();
    },
    StripeModeConfigError,
    StripeModeNotConfiguredError,
  };
});

import { GET, POST } from "@/app/api/ops/billing/stripe-mode/route";

const req = (body: unknown) =>
  new Request("http://x/api/ops/billing/stripe-mode", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

describe("GET /api/ops/billing/stripe-mode", () => {
  beforeEach(() => {
    guard.mockReset();
    ensure.mockReset();
    ensure.mockResolvedValue(undefined);
    stripeModeState.mode = "live";
    guard.mockResolvedValue("actor-1");
  });

  it("reports not configured instead of live when the mode is absent", async () => {
    stripeModeState.mode = "missing";
    const response = await GET(
      new Request("http://x/api/ops/billing/stripe-mode"),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      mode: null,
      configured: false,
      secretReady: false,
    });
  });
});

describe("POST /api/ops/billing/stripe-mode", () => {
  beforeEach(() => {
    guard.mockReset();
    admin.mockReset();
    setMode.mockReset();
    audit.mockReset();
    ensure.mockReset();
    ensure.mockResolvedValue(undefined);
    stripeModeState.mode = "live";
  });

  it("requires a super admin", async () => {
    admin.mockResolvedValue(new Response(null, { status: 403 }));
    const response = await POST(req({ mode: "sandbox", confirm: "SANDBOX" }));
    expect(response.status).toBe(403);
    expect(setMode).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  it("rejects a confirmation that does not match the target", async () => {
    admin.mockResolvedValue("actor-1");
    const response = await POST(req({ mode: "sandbox", confirm: "LIVE" }));
    expect(response.status).toBe(400);
    expect(setMode).not.toHaveBeenCalled();
  });

  it("asks setStripeAccountMode to persist the switch for this actor", async () => {
    admin.mockResolvedValue("actor-1");
    setMode.mockResolvedValue({ from: "live", to: "sandbox" });
    const response = await POST(req({ mode: "sandbox", confirm: "SANDBOX" }));
    expect(response.status).toBe(200);
    expect(setMode).toHaveBeenCalledWith("sandbox", "actor-1");
    expect(audit).not.toHaveBeenCalled();
  });

  it("does not switch when the mode is unchanged", async () => {
    admin.mockResolvedValue("actor-1");
    setMode.mockResolvedValue({ from: "live", to: "live" });
    const response = await POST(req({ mode: "live", confirm: "LIVE" }));
    expect(response.status).toBe(200);
    expect(setMode).toHaveBeenCalledWith("live", "actor-1");
    expect(audit).not.toHaveBeenCalled();
  });
});
