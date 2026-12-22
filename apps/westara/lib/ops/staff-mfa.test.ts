import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const withServiceDbMock = vi.fn();
const deleteRecoveryCodesMock = vi.fn();

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db", () => ({
  withServiceDb: (fn: (db: unknown) => Promise<unknown>) =>
    withServiceDbMock(fn),
}));

vi.mock("@/lib/ops/staff-mfa-recovery", () => ({
  createRecoveryCodesForUser: vi.fn(),
  deleteRecoveryCodesForUser: (...args: unknown[]) =>
    deleteRecoveryCodesMock(...args),
}));

describe("beginStaffMfaSetup", () => {
  beforeEach(() => {
    withServiceDbMock.mockReset();
    deleteRecoveryCodesMock.mockReset();
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("refuses enrollment when INTEGRATION_SECRETS_KEY is unset", async () => {
    vi.stubEnv("INTEGRATION_SECRETS_KEY", "");
    const { beginStaffMfaSetup } = await import("./staff-mfa");

    await expect(
      beginStaffMfaSetup({ userId: "staff-1", email: "ops@example.com" }),
    ).rejects.toThrow("MFA_ENCRYPTION_UNAVAILABLE");
    expect(withServiceDbMock).not.toHaveBeenCalled();
    expect(deleteRecoveryCodesMock).not.toHaveBeenCalled();
  });

  it("stores an encrypted secret when the key is configured", async () => {
    vi.stubEnv("INTEGRATION_SECRETS_KEY", "ab".repeat(32));
    const inserted: Array<{ secretEnc: string }> = [];
    withServiceDbMock.mockImplementation(async (fn) =>
      fn({
        insert: () => ({
          values: (row: { secretEnc: string }) => {
            inserted.push(row);
            return { onConflictDoUpdate: async () => undefined };
          },
        }),
      }),
    );
    const { beginStaffMfaSetup } = await import("./staff-mfa");

    const result = await beginStaffMfaSetup({
      userId: "staff-1",
      email: "ops@example.com",
    });

    expect(result.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
    expect(inserted[0]?.secretEnc.startsWith("enc:v1:")).toBe(true);
  });
});
