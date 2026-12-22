import { beforeEach, describe, expect, it, vi } from "vitest";

const selectLimit = vi.fn();

vi.mock("@/lib/db", () => ({
  withServiceDb: async (fn: (db: unknown) => Promise<unknown>) => {
    const db = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: selectLimit,
          }),
        }),
      }),
      update: () => ({
        set: () => ({
          where: async () => undefined,
        }),
      }),
    };
    return fn(db);
  },
  invalidateOwnerPool: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

describe("getUserTokenVersion", () => {
  beforeEach(() => {
    selectLimit.mockReset();
    vi.resetModules();
  });

  it("returns MISSING_USER_TOKEN_VERSION when user row is gone", async () => {
    selectLimit.mockResolvedValue([]);
    const { getUserTokenVersion, MISSING_USER_TOKEN_VERSION } = await import(
      "./token-version"
    );

    await expect(getUserTokenVersion("deleted-user")).resolves.toBe(
      MISSING_USER_TOKEN_VERSION,
    );
    expect(MISSING_USER_TOKEN_VERSION).toBe(-1);
  });

  it("returns stored version for existing users", async () => {
    selectLimit.mockResolvedValue([{ tokenVersion: 3 }]);
    const { getUserTokenVersion } = await import("./token-version");

    await expect(getUserTokenVersion("live-user")).resolves.toBe(3);
  });

  it("does not treat missing user as version 0 (zombie session bug)", async () => {
    selectLimit.mockResolvedValue([]);
    const { getUserTokenVersion } = await import("./token-version");

    const version = await getUserTokenVersion("gone");
    // Default JWT tokenVersion is 0 — must not match.
    expect(version).not.toBe(0);
  });

  it("captainUserAccountExists is false for deleted users", async () => {
    selectLimit.mockResolvedValue([]);
    const { captainUserAccountExists } = await import("./token-version");

    await expect(captainUserAccountExists("gone")).resolves.toBe(false);
  });
});
