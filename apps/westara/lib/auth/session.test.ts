import { beforeEach, describe, expect, it, vi } from "vitest";

const getServerSessionMock = vi.fn();
const getLiveUserTokenVersionMock = vi.fn();

vi.mock("server-only", () => ({}));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <T>(fn: T) => fn,
}));

vi.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => getServerSessionMock(...args),
}));

vi.mock("./config", () => ({ getAuthOptions: () => ({}) }));

vi.mock("@/lib/auth/token-version", async () => {
  const shared = await import("@/lib/auth/token-version-shared");
  return {
    ...shared,
    getLiveUserTokenVersion: (userId: string) =>
      getLiveUserTokenVersionMock(userId),
  };
});

describe("getApiUserId", () => {
  beforeEach(() => {
    getServerSessionMock.mockReset();
    getLiveUserTokenVersionMock.mockReset();
  });

  it("returns the user id when the session version matches the DB", async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: "user-1" },
      tokenVersion: 3,
    });
    getLiveUserTokenVersionMock.mockResolvedValue(3);
    const { getApiUserId } = await import("./session");
    await expect(getApiUserId()).resolves.toBe("user-1");
  });

  it("rejects a revoked session (token_version bumped)", async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: "user-1" },
      tokenVersion: 2,
    });
    getLiveUserTokenVersionMock.mockResolvedValue(3);
    const { getApiUserId } = await import("./session");
    await expect(getApiUserId()).resolves.toBeNull();
  });

  it("treats a missing session claim as version 0 like the proxy", async () => {
    getServerSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    getLiveUserTokenVersionMock.mockResolvedValue(1);
    const { getApiUserId } = await import("./session");
    await expect(getApiUserId()).resolves.toBeNull();

    getLiveUserTokenVersionMock.mockResolvedValue(0);
    await expect(getApiUserId()).resolves.toBe("user-1");
  });

  it("rejects deleted accounts", async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: "user-1" },
      tokenVersion: 0,
    });
    getLiveUserTokenVersionMock.mockResolvedValue(-1);
    const { getApiUserId } = await import("./session");
    await expect(getApiUserId()).resolves.toBeNull();
  });

  it("fails open on a DB blip", async () => {
    getServerSessionMock.mockResolvedValue({
      user: { id: "user-1" },
      tokenVersion: 0,
    });
    getLiveUserTokenVersionMock.mockRejectedValue(new Error("db down"));
    const { getApiUserId } = await import("./session");
    await expect(getApiUserId()).resolves.toBe("user-1");
  });
});
