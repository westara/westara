import { beforeEach, describe, expect, it, vi } from "vitest";

const ops = vi.hoisted(() => ({
  passkeysEnabled: null as boolean | null,
  load: vi.fn(),
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  peekPlatformRuntimeSettings: () => ({
    flags: { passkeysEnabled: ops.passkeysEnabled },
  }),
  withPlatformPolicy: async (fn: () => unknown) => {
    await ops.load();
    return fn();
  },
}));

const { resetDeploymentModeCacheForTests } = await import(
  "@/lib/deployment/mode"
);
const { activePasskeyHost, resolvePasskeysEnabled } = await import(
  "@/lib/auth/passkey-switch"
);

beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  resetDeploymentModeCacheForTests();
  vi.stubEnv("DEPLOYMENT_MODE", "saas");
  vi.stubEnv("NEXTAUTH_URL", "https://app.example.com");
  ops.passkeysEnabled = null;
});

describe("the Ops passkey switch", () => {
  it("is on until somebody turns it off", async () => {
    expect(await resolvePasskeysEnabled()).toBe(true);
    expect(await activePasskeyHost()).toMatchObject({ id: "app.example.com" });

    ops.passkeysEnabled = false;
    expect(await resolvePasskeysEnabled()).toBe(false);
    expect(await activePasskeyHost()).toBeNull();

    ops.passkeysEnabled = true;
    expect(await activePasskeyHost()).toMatchObject({ id: "app.example.com" });
  });

  it("does not reach self-hosted installs, which have no Ops pages", async () => {
    vi.stubEnv("DEPLOYMENT_MODE", "sovereign");
    ops.passkeysEnabled = false;
    expect(await resolvePasskeysEnabled()).toBe(true);
    expect(await activePasskeyHost()).not.toBeNull();
  });

  it("lets nobody in while the setting cannot be read", async () => {
    ops.load.mockRejectedValue(new Error("settings unavailable"));
    await expect(activePasskeyHost()).rejects.toThrow("settings unavailable");
  });

  it("cannot turn passkeys on where the host does not allow them", async () => {
    vi.stubEnv("NEXTAUTH_URL", "http://192.168.1.20:3003");
    ops.passkeysEnabled = true;
    expect(await activePasskeyHost()).toBeNull();
  });
});
