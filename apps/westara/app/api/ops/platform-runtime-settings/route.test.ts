import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  EMPTY_PLATFORM_RUNTIME_FLAGS,
  emptyPlatformRuntimeSettings,
} from "@/lib/ops/platform-runtime-settings-shared";

const mocks = vi.hoisted(() => ({
  apply: vi.fn(),
  audit: vi.fn(),
  access: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/ops/saas-ops-guard", () => ({
  requireOpsApiAccess: mocks.access,
}));
vi.mock("@/lib/ops/operator-audit", () => ({
  recordOperatorAudit: mocks.audit,
}));
vi.mock("@/lib/ops/live-connect-ops", () => ({
  effectiveLiveConnectSnapshot: () => ({}),
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  applyPlatformRuntimeSettingsPatch: mocks.apply,
  getPlatformRuntimeSettingsMeta: vi.fn(),
  peekPlatformRuntimeSettings: () => ({
    ...emptyPlatformRuntimeSettings(),
    flags: { ...emptyPlatformRuntimeSettings().flags, passkeysEnabled: false },
  }),
}));

const { PATCH } = await import("@/app/api/ops/platform-runtime-settings/route");

const patch = (flags: unknown) =>
  PATCH(
    new Request("https://app.example.com/api/ops/platform-runtime-settings", {
      method: "PATCH",
      body: JSON.stringify({ flags }),
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  mocks.access.mockResolvedValue("operator-1");
  mocks.apply.mockResolvedValue({ meta: emptyPlatformRuntimeSettings() });
});

describe("PATCH /api/ops/platform-runtime-settings", () => {
  // A flag the request schema does not know is dropped, and the answer is ok.
  it.each(Object.keys(EMPTY_PLATFORM_RUNTIME_FLAGS))(
    "saves %s",
    async (flag) => {
      expect((await patch({ [flag]: false })).status).toBe(200);
      expect(mocks.apply.mock.calls[0]?.[0].flags).toEqual({ [flag]: false });
    },
  );

  it("writes a pause of the AI connector to the audit log", async () => {
    await patch({ mcpConnectorEnabled: false });
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({ mcpConnectorEnabled: false }),
      }),
    );
  });

  it("writes the calm sign-up switch to the audit log", async () => {
    await patch({ calmOnboardingEnabled: true });
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: "operator-1",
        metadata: expect.objectContaining({ calmOnboardingEnabled: true }),
      }),
    );
  });

  it.each([
    ["true", false],
    ["false", true],
    ["", true],
  ])("locks the AI connector switch with env %j: %s", async (env, locked) => {
    vi.stubEnv("MCP_CONNECTOR_ENABLED", env);
    const { effective } = await (await patch({})).json();
    expect(effective.envHardOff.mcpConnector).toBe(locked);
  });
});

describe("PATCH /api/ops/platform-runtime-settings, passkeys", () => {
  it("saves the switch and writes who changed it to the audit log", async () => {
    const res = await patch({ passkeysEnabled: false });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      effective: { passkeysEnabled: false },
    });
    expect(mocks.apply.mock.calls[0]?.[0].flags).toEqual({
      passkeysEnabled: false,
    });
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: "operator-1",
        metadata: expect.objectContaining({ passkeysEnabled: false }),
      }),
    );
  });

  it("refuses anything but on, off or default", async () => {
    expect((await patch({ passkeysEnabled: "off" })).status).toBe(400);
    expect(mocks.apply).not.toHaveBeenCalled();
  });

  it("is closed without Ops access", async () => {
    mocks.access.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await patch({ passkeysEnabled: false })).status).toBe(403);
    expect(mocks.apply).not.toHaveBeenCalled();
  });
});
