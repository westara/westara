import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { confirmedOnce, HERE, NOT_HERE } from "@/test/recent-person";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/password", () => ({
  hashPassword: vi.fn(async () => "hashed-new"),
  verifyPasswordSafe: vi.fn(async () => true),
  isPasswordStrongEnough: vi.fn(() => true),
}));

vi.mock("@/lib/auth/token-version", () => ({
  invalidateUserTokenVersionCache: vi.fn(),
}));

vi.mock("@/lib/auth/captain-sessions", () => ({
  revokeActiveCaptainSessions: vi.fn(
    async (db: { dbId: number }, userId: string) => {
      state.writes.push({ dbId: db.dbId, kind: "revoke", userId });
    },
  ),
}));

vi.mock("@/lib/auth/bootstrap-new-captain-account", () => ({
  bootstrapNewCaptainAccount: vi.fn(),
}));

type HibpFetch = (url: string, init?: RequestInit) => Promise<Response>;
const hibp = vi.hoisted(() => ({
  fetchImpl: undefined as HibpFetch | undefined,
}));

// Real breach check; the test decides what the range API answers.
vi.mock("@/lib/auth/breached-password", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/auth/breached-password")>();
  return {
    ...actual,
    assertPasswordNotBreached: (password: string) =>
      actual.assertPasswordNotBreached(
        password,
        hibp.fetchImpl ? { fetchImpl: hibp.fetchImpl, env: {} } : undefined,
      ),
  };
});

vi.mock("@/lib/logger", () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

type UserRow = {
  id: string;
  email: string;
  passwordHash: string | null;
};

const state: {
  user: UserRow | null;
  updateReturning: { id: string }[];
  deleted: unknown[][];
  writes: {
    dbId: number;
    kind: string;
    userId?: string;
    setKeys?: string[];
  }[];
  txCount: number;
  serviceCount: number;
  committed: boolean;
  failDelete: boolean;
} = {
  user: null,
  updateReturning: [],
  deleted: [],
  writes: [],
  txCount: 0,
  serviceCount: 0,
  committed: false,
  failDelete: false,
};

let dbSeq = 0;

function collectParamValues(
  node: unknown,
  out: unknown[] = [],
  seen = new Set<unknown>(),
): unknown[] {
  if (node === null || typeof node !== "object") return out;
  if (seen.has(node)) return out;
  seen.add(node);
  const record = node as Record<string, unknown>;
  if ("value" in record && "encoder" in record) out.push(record.value);
  // Values inside a raw sql`` fragment stand there as plain strings.
  if (Array.isArray(record.queryChunks)) {
    out.push(...record.queryChunks.filter((c) => typeof c === "string"));
  }
  for (const value of Object.values(record)) {
    if (Array.isArray(value)) {
      for (const item of value) collectParamValues(item, out, seen);
    } else {
      collectParamValues(value, out, seen);
    }
  }
  return out;
}

function mockDb() {
  const dbId = ++dbSeq;
  return {
    dbId,
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => (state.user ? [state.user] : []),
        }),
      }),
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: (clause: unknown) => {
          state.writes.push({
            dbId,
            kind: "update",
            setKeys: Object.keys(values),
          });
          const settled = Promise.resolve(undefined);
          return Object.assign(settled, {
            returning: async () => state.updateReturning,
            clause,
          });
        },
      }),
    }),
    delete: () => ({
      where: async (clause: unknown) => {
        state.writes.push({ dbId, kind: "delete" });
        state.deleted.push(collectParamValues(clause));
        if (state.failDelete) throw new Error("TOKEN_DELETE_FAILED");
      },
    }),
  };
}

vi.mock("@/lib/db", () => ({
  withServiceDb: async (
    fn: (db: ReturnType<typeof mockDb>) => Promise<unknown>,
  ) => {
    state.serviceCount += 1;
    return fn(mockDb());
  },
  withServiceDbTransaction: async (
    fn: (db: ReturnType<typeof mockDb>) => Promise<unknown>,
  ) => {
    state.txCount += 1;
    const db = mockDb();
    const writesBefore = state.writes.length;
    const deletedBefore = state.deleted.length;
    try {
      const result = await fn(db);
      state.committed = true;
      return result;
    } catch (error) {
      state.writes.splice(writesBefore);
      state.deleted.splice(deletedBefore);
      state.committed = false;
      throw error;
    }
  },
}));

const user = {
  id: "user-1",
  email: "Captain@Example.com",
  passwordHash: "hashed-old",
};

/** Links and codes to the address, and an email change that still waits. */
const DROPPED_WITH_A_NEW_PASSWORD = [
  ["captain@example.com", "code:captain@example.com:"],
  ["email-change:user-1:"],
];

function writeDbIds() {
  return new Set(state.writes.map((write) => write.dbId));
}

describe("verification tokens on password change", () => {
  beforeEach(async () => {
    state.user = { ...user };
    state.updateReturning = [{ id: user.id }];
    state.deleted = [];
    state.writes = [];
    state.txCount = 0;
    state.serviceCount = 0;
    state.committed = false;
    state.failDelete = false;
    const { revokeActiveCaptainSessions } = await import(
      "@/lib/auth/captain-sessions"
    );
    const { invalidateUserTokenVersionCache } = await import(
      "@/lib/auth/token-version"
    );
    vi.mocked(revokeActiveCaptainSessions).mockClear();
    vi.mocked(invalidateUserTokenVersionCache).mockClear();
  });

  it("deletes outstanding tokens for the normalized email when the password changes", async () => {
    const { changeCaptainPassword } = await import("./account-security");
    await changeCaptainPassword(user.id, "current-password", "next-password-1");
    expect(state.deleted).toEqual(DROPPED_WITH_A_NEW_PASSWORD);
    expect(
      state.deleted.flat().some((value) => String(value).includes("verified:")),
    ).toBe(false);
  });

  it("deletes outstanding tokens when a password is set for the first time", async () => {
    state.user = { ...user, passwordHash: null };
    const { setCaptainPasswordForUser } = await import("./account-security");
    await setCaptainPasswordForUser(user.id, "next-password-1", HERE);
    expect(state.deleted).toEqual(DROPPED_WITH_A_NEW_PASSWORD);
  });

  it("leaves tokens in place when the current password is wrong", async () => {
    const { verifyPasswordSafe } = await import("./password");
    vi.mocked(verifyPasswordSafe).mockResolvedValueOnce(false);
    const { changeCaptainPassword } = await import("./account-security");
    await expect(
      changeCaptainPassword(user.id, "wrong-password", "next-password-1"),
    ).rejects.toThrow("INVALID_CURRENT_PASSWORD");
    expect(state.deleted).toEqual([]);
  });

  it("leaves tokens in place when the new password is weak", async () => {
    const { isPasswordStrongEnough } = await import("./password");
    vi.mocked(isPasswordStrongEnough).mockReturnValueOnce(false);
    const { changeCaptainPassword } = await import("./account-security");
    await expect(
      changeCaptainPassword(user.id, "current-password", "short"),
    ).rejects.toThrow("WEAK_PASSWORD");
    expect(state.deleted).toEqual([]);
  });

  it("leaves tokens in place when a password is already set", async () => {
    const { setCaptainPasswordForUser } = await import("./account-security");
    await expect(
      setCaptainPasswordForUser(user.id, "next-password-1", HERE),
    ).rejects.toThrow("PASSWORD_ALREADY_SET");
    expect(state.deleted).toEqual([]);
  });

  it("rejects omit-current on a password session and leaves the hash", async () => {
    const { setOrReplaceCaptainPasswordWithoutCurrent } = await import(
      "./account-security"
    );
    await expect(
      setOrReplaceCaptainPasswordWithoutCurrent(user.id, "next-password-1", {
        person: HERE,
        allowReplace: false,
      }),
    ).rejects.toThrow("CURRENT_PASSWORD_REQUIRED");
    expect(state.deleted).toEqual([]);
    expect(state.writes).toEqual([]);
  });

  it("replaces the hash from a fresh magic-link session without the current password", async () => {
    const { verifyPasswordSafe } = await import("./password");
    vi.mocked(verifyPasswordSafe).mockResolvedValueOnce(false);
    const { setOrReplaceCaptainPasswordWithoutCurrent } = await import(
      "./account-security"
    );
    await setOrReplaceCaptainPasswordWithoutCurrent(
      user.id,
      "next-password-1",
      { person: HERE, allowReplace: true },
    );
    expect(state.deleted).toEqual(DROPPED_WITH_A_NEW_PASSWORD);
    expect(state.writes.some((write) => write.kind === "update")).toBe(true);
  });

  it("leaves the hash when a magic-link replace is weak or matches the current password", async () => {
    const { isPasswordStrongEnough, verifyPasswordSafe } = await import(
      "./password"
    );
    vi.mocked(isPasswordStrongEnough).mockReturnValueOnce(false);
    const { setOrReplaceCaptainPasswordWithoutCurrent } = await import(
      "./account-security"
    );
    await expect(
      setOrReplaceCaptainPasswordWithoutCurrent(user.id, "short", {
        person: HERE,
        allowReplace: true,
      }),
    ).rejects.toThrow("WEAK_PASSWORD");
    expect(state.deleted).toEqual([]);

    vi.mocked(verifyPasswordSafe).mockResolvedValueOnce(true);
    await expect(
      setOrReplaceCaptainPasswordWithoutCurrent(user.id, "next-password-1", {
        person: HERE,
        allowReplace: true,
      }),
    ).rejects.toThrow("PASSWORD_UNCHANGED");
    expect(state.deleted).toEqual([]);
  });

  it("still sets a first password when the session is not a magic link", async () => {
    state.user = { ...user, passwordHash: null };
    const { setOrReplaceCaptainPasswordWithoutCurrent } = await import(
      "./account-security"
    );
    await setOrReplaceCaptainPasswordWithoutCurrent(
      user.id,
      "next-password-1",
      { person: HERE, allowReplace: false },
    );
    expect(state.deleted).toEqual(DROPPED_WITH_A_NEW_PASSWORD);
  });

  it("does not set a first password from an old session", async () => {
    state.user = { ...user, passwordHash: null };
    const { setOrReplaceCaptainPasswordWithoutCurrent } = await import(
      "./account-security"
    );
    await expect(
      setOrReplaceCaptainPasswordWithoutCurrent(user.id, "next-password-1", {
        person: NOT_HERE,
        allowReplace: false,
      }),
    ).rejects.toThrow("RECENT_SIGN_IN_REQUIRED");
    expect(state.writes).toEqual([]);
  });

  it("uses up a confirmation only for a password that was accepted", async () => {
    state.user = { ...user, passwordHash: null };
    const { setOrReplaceCaptainPasswordWithoutCurrent } = await import(
      "./account-security"
    );
    const { isPasswordStrongEnough } = await import("@/lib/auth/password");
    const person = confirmedOnce();
    const set = () =>
      setOrReplaceCaptainPasswordWithoutCurrent(user.id, "next-password-1", {
        person,
        allowReplace: false,
      });
    vi.mocked(isPasswordStrongEnough).mockReturnValueOnce(false);
    await expect(set()).rejects.toThrow("WEAK_PASSWORD");
    expect(person.left).toBe(1);
    await set();
    expect(person.left).toBe(0);
    const written = state.writes.length;
    await expect(set()).rejects.toThrow("RECENT_SIGN_IN_REQUIRED");
    expect(state.writes).toHaveLength(written);
  });

  it("never replaces a password with a confirmation alone", async () => {
    state.user = { ...user };
    const { setOrReplaceCaptainPasswordWithoutCurrent } = await import(
      "./account-security"
    );
    const person = confirmedOnce();
    await expect(
      setOrReplaceCaptainPasswordWithoutCurrent(user.id, "next-password-1", {
        person,
        allowReplace: false,
      }),
    ).rejects.toThrow("CURRENT_PASSWORD_REQUIRED");
    expect(person.left).toBe(1);
    expect(state.writes).toEqual([]);
  });

  it("deletes tokens from the ops password set when a row matches", async () => {
    const { setCaptainPassword } = await import("./credentials");
    await expect(
      setCaptainPassword("  Captain@Example.com ", "next-password-1"),
    ).resolves.toBe(true);
    expect(state.deleted).toEqual(DROPPED_WITH_A_NEW_PASSWORD);
  });

  it("does not delete tokens when the ops password set matches nobody", async () => {
    state.updateReturning = [];
    const { setCaptainPassword } = await import("./credentials");
    const { revokeActiveCaptainSessions } = await import(
      "@/lib/auth/captain-sessions"
    );
    await expect(
      setCaptainPassword("missing@example.com", "next-password-1"),
    ).resolves.toBe(false);
    expect(state.deleted).toEqual([]);
    expect(revokeActiveCaptainSessions).not.toHaveBeenCalled();
    expect(state.txCount).toBe(1);
    expect(state.committed).toBe(true);
  });

  it("commits the hash update, token delete, and session revoke in one transaction", async () => {
    const { changeCaptainPassword, setCaptainPasswordForUser } = await import(
      "./account-security"
    );
    const { revokeActiveCaptainSessions } = await import(
      "@/lib/auth/captain-sessions"
    );

    await changeCaptainPassword(user.id, "current-password", "next-password-1");
    expect(state.txCount).toBe(1);
    expect(state.serviceCount).toBe(1);
    expect(state.committed).toBe(true);
    expect(writeDbIds().size).toBe(1);
    expect(state.writes.map((write) => write.kind)).toEqual([
      "update",
      "delete",
      "delete",
      "revoke",
    ]);
    expect(revokeActiveCaptainSessions).toHaveBeenCalledWith(
      expect.objectContaining({ dbId: state.writes[0]?.dbId }),
      user.id,
    );

    state.user = { ...user, passwordHash: null };
    state.writes = [];
    state.deleted = [];
    state.txCount = 0;
    state.serviceCount = 0;
    await setCaptainPasswordForUser(user.id, "next-password-1", HERE);
    expect(state.txCount).toBe(1);
    expect(writeDbIds().size).toBe(1);
    expect(state.writes.map((write) => write.kind)).toEqual([
      "update",
      "delete",
      "delete",
      "revoke",
    ]);

    state.writes = [];
    state.deleted = [];
    state.txCount = 0;
    state.serviceCount = 0;
    const { setCaptainPassword } = await import("./credentials");
    await expect(
      setCaptainPassword("  Captain@Example.com ", "next-password-1"),
    ).resolves.toBe(true);
    expect(state.serviceCount).toBe(0);
    expect(state.txCount).toBe(1);
    expect(state.committed).toBe(true);
    expect(writeDbIds().size).toBe(1);
    expect(state.writes.map((write) => write.kind)).toEqual([
      "update",
      "delete",
      "delete",
      "revoke",
    ]);
    expect(state.writes[0]?.setKeys).toContain("tokenVersion");
    expect(state.writes[3]?.userId).toBe(user.id);
    const { invalidateUserTokenVersionCache } = await import(
      "@/lib/auth/token-version"
    );
    expect(invalidateUserTokenVersionCache).toHaveBeenCalledWith(user.id);
  });

  it("rolls back the hash update and token delete when the token delete fails", async () => {
    state.failDelete = true;
    const { changeCaptainPassword } = await import("./account-security");
    const { revokeActiveCaptainSessions } = await import(
      "@/lib/auth/captain-sessions"
    );
    await expect(
      changeCaptainPassword(user.id, "current-password", "next-password-1"),
    ).rejects.toThrow("TOKEN_DELETE_FAILED");
    expect(state.committed).toBe(false);
    expect(state.deleted).toEqual([]);
    expect(state.writes).toEqual([]);
    expect(revokeActiveCaptainSessions).not.toHaveBeenCalled();
  });

  it("rolls back the hash update and token delete when session revoke fails", async () => {
    const { revokeActiveCaptainSessions } = await import(
      "@/lib/auth/captain-sessions"
    );
    vi.mocked(revokeActiveCaptainSessions).mockRejectedValueOnce(
      new Error("REVOKE_FAILED"),
    );
    const { setCaptainPasswordForUser } = await import("./account-security");
    state.user = { ...user, passwordHash: null };
    await expect(
      setCaptainPasswordForUser(user.id, "next-password-1", HERE),
    ).rejects.toThrow("REVOKE_FAILED");
    expect(state.committed).toBe(false);
    expect(state.deleted).toEqual([]);
    expect(state.writes).toEqual([]);

    vi.mocked(revokeActiveCaptainSessions).mockRejectedValueOnce(
      new Error("REVOKE_FAILED"),
    );
    const { setCaptainPassword } = await import("./credentials");
    await expect(
      setCaptainPassword("captain@example.com", "next-password-1"),
    ).rejects.toThrow("REVOKE_FAILED");
    expect(state.committed).toBe(false);
    expect(state.deleted).toEqual([]);
    expect(state.writes).toEqual([]);
  });

  it("does not open the password transaction when the current password is wrong", async () => {
    const { verifyPasswordSafe } = await import("./password");
    vi.mocked(verifyPasswordSafe).mockResolvedValueOnce(false);
    const { changeCaptainPassword } = await import("./account-security");
    await expect(
      changeCaptainPassword(user.id, "wrong-password", "next-password-1"),
    ).rejects.toThrow("INVALID_CURRENT_PASSWORD");
    expect(state.txCount).toBe(0);
    expect(state.committed).toBe(false);
  });
});

/** Range API answering that `password` appeared `count` times. */
function rangeFetchListing(password: string, count: number) {
  const suffix = createHash("sha1")
    .update(password)
    .digest("hex")
    .toUpperCase()
    .slice(5);
  return vi.fn<HibpFetch>(
    async () =>
      new Response(`${"0".repeat(35)}:4\r\n${suffix}:${count}`, {
        status: 200,
      }),
  );
}

describe("breached password check on a new password", () => {
  const NEW_PASSWORD = "next-password-1";

  beforeEach(async () => {
    state.user = { ...user };
    state.updateReturning = [{ id: user.id }];
    state.deleted = [];
    state.writes = [];
    state.txCount = 0;
    state.serviceCount = 0;
    state.committed = false;
    state.failDelete = false;
    hibp.fetchImpl = undefined;
    const { hashPassword, verifyPasswordSafe } = await import("./password");
    vi.mocked(hashPassword).mockClear();
    vi.mocked(verifyPasswordSafe).mockReset();
    vi.mocked(verifyPasswordSafe).mockResolvedValue(true);
  });

  it("password change rejects a breached password before any write", async () => {
    hibp.fetchImpl = rangeFetchListing(NEW_PASSWORD, 9);
    const { changeCaptainPassword } = await import("./account-security");
    await expect(
      changeCaptainPassword(user.id, "current-password", NEW_PASSWORD),
    ).rejects.toThrow("BREACHED_PASSWORD");
    expect(state.writes).toEqual([]);
    expect(state.txCount).toBe(0);
    expect(hibp.fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("password change goes through when not breached or when HIBP fails", async () => {
    const { changeCaptainPassword } = await import("./account-security");
    hibp.fetchImpl = rangeFetchListing(NEW_PASSWORD, 0);
    await changeCaptainPassword(user.id, "current-password", NEW_PASSWORD);
    expect(state.committed).toBe(true);

    state.committed = false;
    hibp.fetchImpl = vi.fn<HibpFetch>(async () => {
      throw new TypeError("fetch failed");
    });
    await changeCaptainPassword(user.id, "current-password", NEW_PASSWORD);
    expect(state.committed).toBe(true);
  });

  it("does not call HIBP when the local policy already fails", async () => {
    hibp.fetchImpl = rangeFetchListing("short", 9);
    const { isPasswordStrongEnough } = await import("./password");
    vi.mocked(isPasswordStrongEnough).mockReturnValueOnce(false);
    const { changeCaptainPassword } = await import("./account-security");
    await expect(
      changeCaptainPassword(user.id, "current-password", "short"),
    ).rejects.toThrow("WEAK_PASSWORD");
    expect(hibp.fetchImpl).not.toHaveBeenCalled();
  });

  it("first-time set rejects a breached password and accepts a clean one", async () => {
    state.user = { ...user, passwordHash: null };
    const { setCaptainPasswordForUser } = await import("./account-security");
    hibp.fetchImpl = rangeFetchListing(NEW_PASSWORD, 3);
    await expect(
      setCaptainPasswordForUser(user.id, NEW_PASSWORD, HERE),
    ).rejects.toThrow("BREACHED_PASSWORD");
    expect(state.writes).toEqual([]);

    hibp.fetchImpl = vi.fn<HibpFetch>(
      async () => new Response("busy", { status: 503 }),
    );
    await setCaptainPasswordForUser(user.id, NEW_PASSWORD, HERE);
    expect(state.committed).toBe(true);
  });

  it("magic-link replace rejects a breached password and accepts a clean one", async () => {
    const { verifyPasswordSafe } = await import("./password");
    vi.mocked(verifyPasswordSafe).mockResolvedValue(false);
    const { setOrReplaceCaptainPasswordWithoutCurrent } = await import(
      "./account-security"
    );
    const session = { person: HERE, allowReplace: true };

    hibp.fetchImpl = rangeFetchListing(NEW_PASSWORD, 120);
    await expect(
      setOrReplaceCaptainPasswordWithoutCurrent(user.id, NEW_PASSWORD, session),
    ).rejects.toThrow("BREACHED_PASSWORD");
    expect(state.writes).toEqual([]);

    hibp.fetchImpl = rangeFetchListing("something-else-entirely", 120);
    await setOrReplaceCaptainPasswordWithoutCurrent(
      user.id,
      NEW_PASSWORD,
      session,
    );
    expect(state.committed).toBe(true);
  });

  it("first set through the no-current route also runs the check", async () => {
    state.user = { ...user, passwordHash: null };
    hibp.fetchImpl = rangeFetchListing(NEW_PASSWORD, 2);
    const { setOrReplaceCaptainPasswordWithoutCurrent } = await import(
      "./account-security"
    );
    await expect(
      setOrReplaceCaptainPasswordWithoutCurrent(user.id, NEW_PASSWORD, {
        person: HERE,
        allowReplace: false,
      }),
    ).rejects.toThrow("BREACHED_PASSWORD");
    expect(state.writes).toEqual([]);
  });

  it("signup rejects a breached password before hashing or any lookup", async () => {
    hibp.fetchImpl = rangeFetchListing(NEW_PASSWORD, 7);
    const { hashPassword } = await import("./password");
    const { registerCaptainAccount } = await import("./credentials");
    await expect(
      registerCaptainAccount({
        email: "new@example.com",
        password: NEW_PASSWORD,
      }),
    ).rejects.toThrow("BREACHED_PASSWORD");
    expect(hashPassword).not.toHaveBeenCalled();
    expect(state.serviceCount).toBe(0);
  });

  it("signup carries on past the check when not breached or HIBP fails", async () => {
    const { hashPassword } = await import("./password");
    const { registerCaptainAccount } = await import("./credentials");
    // The mock DB already holds a user, so a passing check ends at EMAIL_EXISTS.
    for (const fetchImpl of [
      rangeFetchListing(NEW_PASSWORD, 0),
      vi.fn<HibpFetch>(async () => {
        throw new TypeError("fetch failed");
      }),
    ]) {
      hibp.fetchImpl = fetchImpl;
      await expect(
        registerCaptainAccount({
          email: "captain@example.com",
          password: NEW_PASSWORD,
        }),
      ).rejects.toThrow("EMAIL_EXISTS");
    }
    expect(hashPassword).toHaveBeenCalledTimes(2);
  });

  it("ops password set (setCaptainPassword) rejects a breached password before any write", async () => {
    hibp.fetchImpl = rangeFetchListing(NEW_PASSWORD, 9);
    const { hashPassword } = await import("./password");
    vi.mocked(hashPassword).mockClear();
    const { setCaptainPassword } = await import("./credentials");
    await expect(
      setCaptainPassword("captain@example.com", NEW_PASSWORD),
    ).rejects.toThrow("BREACHED_PASSWORD");
    expect(hibp.fetchImpl).toHaveBeenCalledTimes(1);
    expect(hashPassword).not.toHaveBeenCalled();
    expect(state.writes).toEqual([]);
  });

  it("ops password set (setCaptainPassword) succeeds when clean or HIBP fails", async () => {
    const { setCaptainPassword } = await import("./credentials");
    for (const fetchImpl of [
      rangeFetchListing("something-else-entirely", 120),
      vi.fn<HibpFetch>(async () => new Response("busy", { status: 503 })),
      vi.fn<HibpFetch>(async () => {
        throw new TypeError("fetch failed");
      }),
    ]) {
      hibp.fetchImpl = fetchImpl;
      await expect(
        setCaptainPassword("captain@example.com", NEW_PASSWORD),
      ).resolves.toBe(true);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });
});
