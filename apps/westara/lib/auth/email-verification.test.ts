import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const withServiceDbMock = vi.fn();
const funnelMock = vi.fn();

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db", () => ({
  withServiceDb: (fn: (db: unknown) => Promise<unknown>) =>
    withServiceDbMock(fn),
}));

vi.mock("@/lib/email/resend-client", () => ({
  isResendConfigured: () => false,
  sendCaptainEmail: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

vi.mock("@/lib/analytics/auth-funnel-outcomes", () => ({
  recordAuthFunnelOutcomeFireAndForget: (...args: unknown[]) =>
    funnelMock(...args),
}));

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

type MockState = {
  /** Rows returned by successive select().limit() calls (shared across txs). */
  selectResults: unknown[][];
  selectCall: number;
  /** Rows returned by successive delete().where().returning() calls. */
  deleteReturningResults: unknown[][];
  deleteReturningCall: number;
  deletedIdentifiers: string[];
  inserted: unknown[];
  updatedEmails: string[];
};

type MockDb = {
  select: () => {
    from: () => {
      where: () => {
        limit: () => Promise<unknown[]> & {
          for: (mode: "update") => Promise<unknown[]>;
        };
      };
    };
  };
  insert: () => {
    values: (row: unknown) => Promise<void>;
  };
  update: () => {
    set: () => {
      where: () => Promise<void>;
    };
  };
  delete: () => {
    where: () => Promise<undefined> & {
      returning: () => Promise<unknown[]>;
    };
  };
  transaction: <T>(fn: (tx: MockDb) => Promise<T>) => Promise<T>;
};

function createMockDb(state: MockState): MockDb {
  const db: MockDb = {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: () => {
            const batch = state.selectResults[state.selectCall] ?? [];
            state.selectCall += 1;
            // Plain, or as a row lock: `.limit(1).for("update")`.
            return Object.assign(Promise.resolve(batch), {
              for: async () => batch,
            });
          },
        }),
      }),
    }),
    insert: () => ({
      values: async (row: unknown) => {
        state.inserted.push(row);
      },
    }),
    update: () => ({
      set: () => ({
        where: async () => {
          state.updatedEmails.push("updated");
        },
      }),
    }),
    delete: () => ({
      where: () => {
        state.deletedIdentifiers.push("deleted");
        // Promise for `await delete().where()`; `.returning()` for claim path.
        const promise = Promise.resolve(undefined) as Promise<undefined> & {
          returning: () => Promise<unknown[]>;
        };
        promise.returning = async () => {
          const batch =
            state.deleteReturningResults[state.deleteReturningCall] ?? [];
          state.deleteReturningCall += 1;
          return batch;
        };
        return promise;
      },
    }),
    transaction: async <T>(fn: (tx: MockDb) => Promise<T>): Promise<T> =>
      fn(db),
  };
  return db;
}

function emptyState(
  partial: Partial<MockState> &
    Pick<MockState, "selectResults" | "deleteReturningResults">,
): MockState {
  return {
    selectCall: 0,
    deleteReturningCall: 0,
    deletedIdentifiers: [],
    inserted: [],
    updatedEmails: [],
    ...partial,
  };
}

describe("createEmailVerificationToken", () => {
  beforeEach(() => {
    withServiceDbMock.mockReset();
    funnelMock.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("wipes prior tokens for the email and inserts a hashed token", async () => {
    const state = emptyState({
      selectResults: [],
      deleteReturningResults: [],
    });
    withServiceDbMock.mockImplementation(async (fn) => fn(createMockDb(state)));

    const { createEmailVerificationToken } = await import(
      "./email-verification"
    );
    const raw = await createEmailVerificationToken("  User@Example.com ");

    expect(raw).toMatch(/^[a-f0-9]{64}$/);
    expect(state.deletedIdentifiers).toHaveLength(1);
    expect(state.inserted).toHaveLength(1);
    const row = state.inserted[0] as {
      identifier: string;
      token: string;
      expires: Date;
    };
    expect(row.identifier).toBe("user@example.com");
    expect(row.token).toBe(hashToken(raw));
    expect(row.expires.getTime()).toBeGreaterThan(Date.now());
  });
});

describe("verifyEmailToken", () => {
  beforeEach(() => {
    withServiceDbMock.mockReset();
    funnelMock.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("confirms a valid unexpired token, stores a consumed marker, records funnel", async () => {
    const raw = "a".repeat(64);
    const state = emptyState({
      // The link is there, and no unconfirmed account with a password.
      selectResults: [[{ identifier: "user@example.com" }], []],
      deleteReturningResults: [],
    });
    withServiceDbMock.mockImplementation(async (fn) => fn(createMockDb(state)));

    const { verifyEmailToken } = await import("./email-verification");
    await expect(verifyEmailToken("user@example.com", raw)).resolves.toBe(
      "confirmed",
    );
    expect(state.updatedEmails).toEqual(["updated"]);
    // Google/Apple, passkeys, AI apps, this link and its siblings, old marker
    expect(state.deletedIdentifiers).toHaveLength(5);
    expect(state.inserted).toEqual([
      expect.objectContaining({
        identifier: "verified:user@example.com",
        token: hashToken(raw),
      }),
    ]);
    expect(funnelMock).toHaveBeenCalledWith("email_verified");
  });

  it("is invalid when no consumed marker matches", async () => {
    const state = emptyState({
      selectResults: [[], []],
      deleteReturningResults: [],
    });
    withServiceDbMock.mockImplementation(async (fn) => fn(createMockDb(state)));

    const { verifyEmailToken } = await import("./email-verification");
    await expect(
      verifyEmailToken("user@example.com", "deadbeef"),
    ).resolves.toBe("invalid");
    expect(state.updatedEmails).toEqual([]);
    expect(funnelMock).not.toHaveBeenCalled();
  });

  it("is invalid for a wrong token even when the account is verified", async () => {
    const state = emptyState({
      // The link and its marker are looked up; account state never is.
      selectResults: [[], []],
      deleteReturningResults: [],
    });
    withServiceDbMock.mockImplementation(async (fn) => fn(createMockDb(state)));

    const { verifyEmailToken } = await import("./email-verification");
    await expect(
      verifyEmailToken("verified@example.com", "wrong-token"),
    ).resolves.toBe("invalid");
    expect(state.selectCall).toBe(2);
  });

  it("treats a re-opened consumed link as success (idempotent re-open)", async () => {
    const state = emptyState({
      // The link is used up, its marker is there.
      selectResults: [[], [{ identifier: "verified:user@example.com" }]],
      deleteReturningResults: [],
    });
    withServiceDbMock.mockImplementation(async (fn) => fn(createMockDb(state)));

    const { verifyEmailToken } = await import("./email-verification");
    await expect(
      verifyEmailToken("user@example.com", "already-used-token"),
    ).resolves.toBe("confirmed");
    // Same link, second open: no second funnel event. The link flag is
    // stamped again so a consumed click still counts as verified-by-link.
    expect(state.updatedEmails).toEqual(["updated"]);
    expect(funnelMock).not.toHaveBeenCalled();
  });
});
