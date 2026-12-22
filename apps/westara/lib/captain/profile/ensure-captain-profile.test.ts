import { beforeEach, describe, expect, it, vi } from "vitest";

const valuesCalls: unknown[][] = [];
const conflictCalls: string[] = [];
/** Primary keys kept by ON CONFLICT DO NOTHING. */
const profileRowIds = new Set<string>();
const withUserDbMock = vi.fn();
const selectLimit = vi.fn();
/**
 * A timed-out test can still finish its insert after the next beforeEach
 * cleared `valuesCalls`. Writes stamped with an older epoch are dropped.
 */
let writeEpoch = 0;

vi.mock("@/lib/db", () => ({
  withServiceDb: async (fn: (db: unknown) => Promise<unknown>) => {
    const epoch = writeEpoch;
    let insertCall = 0;
    const db = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: selectLimit,
          }),
        }),
      }),
      insert: () => {
        insertCall += 1;
        const label = insertCall === 1 ? "profiles" : "settings";
        return {
          values: (payload: unknown) => {
            if (epoch === writeEpoch) valuesCalls.push([label, payload]);
            return {
              onConflictDoNothing: async () => {
                if (epoch !== writeEpoch) return;
                if (label === "profiles") {
                  const id = (payload as { id?: string }).id;
                  if (id) profileRowIds.add(id);
                }
                conflictCalls.push(label);
              },
            };
          },
        };
      },
    };
    return fn(db);
  },
  withUserDb: (userId: string, fn: (db: unknown) => Promise<unknown>) =>
    withUserDbMock(userId, fn),
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn() },
}));

beforeEach(() => {
  writeEpoch += 1;
  valuesCalls.length = 0;
  conflictCalls.length = 0;
  profileRowIds.clear();
  vi.resetModules();
});

describe("ensureCaptainProfileShell", () => {
  beforeEach(() => {
    valuesCalls.length = 0;
    conflictCalls.length = 0;
    selectLimit.mockReset();
    selectLimit.mockResolvedValue([{ id: "user-1", name: "Ada" }]);
    withUserDbMock.mockReset();
    withUserDbMock.mockImplementation(
      async (_userId: string, fn: (db: unknown) => Promise<unknown>) => fn({}),
    );
  });

  it("inserts profile and settings shells via service db", async () => {
    const { ensureCaptainProfileShell } = await import(
      "./ensure-captain-profile"
    );

    await ensureCaptainProfileShell("user-1", { displayName: "Ada" });

    expect(valuesCalls).toEqual([
      ["profiles", { id: "user-1", displayName: "Ada" }],
      ["settings", { userId: "user-1", theme: "system" }],
    ]);
    expect(conflictCalls).toEqual(["profiles", "settings"]);
  });

  it("defaults display name when empty", async () => {
    selectLimit.mockResolvedValue([{ id: "user-2", name: null }]);
    const { ensureCaptainProfileShell } = await import(
      "./ensure-captain-profile"
    );

    await ensureCaptainProfileShell("user-2", { displayName: "  " });

    expect(valuesCalls[0]).toEqual([
      "profiles",
      { id: "user-2", displayName: "You" },
    ]);
  });

  it("keeps one profile row when ensure runs twice", async () => {
    const { ensureCaptainProfileShell } = await import(
      "./ensure-captain-profile"
    );

    await ensureCaptainProfileShell("user-1", { displayName: "Ada" });
    await ensureCaptainProfileShell("user-1", { displayName: "Ada" });

    expect([...profileRowIds]).toEqual(["user-1"]);
    expect(conflictCalls.filter((label) => label === "profiles")).toEqual([
      "profiles",
      "profiles",
    ]);
  });

  it("coalesces concurrent ensures into one insert", async () => {
    const { ensureCaptainProfileShell } = await import(
      "./ensure-captain-profile"
    );

    await Promise.all([
      ensureCaptainProfileShell("user-1", { displayName: "Ada" }),
      ensureCaptainProfileShell("user-1", { displayName: "Ada" }),
    ]);

    expect([...profileRowIds]).toEqual(["user-1"]);
    expect(conflictCalls.filter((label) => label === "profiles")).toEqual([
      "profiles",
    ]);
  });

  it("throws CaptainAccountGoneError when users row is missing", async () => {
    selectLimit.mockResolvedValue([]);
    const { ensureCaptainProfileShell, CaptainAccountGoneError } = await import(
      "./ensure-captain-profile"
    );

    await expect(
      ensureCaptainProfileShell("deleted-user"),
    ).rejects.toBeInstanceOf(CaptainAccountGoneError);
    expect(valuesCalls).toHaveLength(0);
  });

  it("ensureCaptainProfileForRead maps a missing users row to PROFILE_NOT_FOUND", async () => {
    selectLimit.mockResolvedValue([]);
    const { ensureCaptainProfileForRead } = await import(
      "./ensure-captain-profile"
    );

    await expect(ensureCaptainProfileForRead("gone-read")).rejects.toThrow(
      "PROFILE_NOT_FOUND",
    );
    expect(valuesCalls).toHaveLength(0);
  });

  it("ensureCaptainProfileShellSafe returns false when account is gone", async () => {
    selectLimit.mockResolvedValue([]);
    const { ensureCaptainProfileShellSafe } = await import(
      "./ensure-captain-profile"
    );

    await expect(ensureCaptainProfileShellSafe("deleted-safe")).resolves.toBe(
      false,
    );
  });

  it("ensureCaptainProfileShellSafe returns true on success", async () => {
    const { ensureCaptainProfileShellSafe } = await import(
      "./ensure-captain-profile"
    );

    await expect(ensureCaptainProfileShellSafe("user-3")).resolves.toBe(true);
  });

  it("ensureCaptainProfileShellSafe logs drizzle cause on query failure", async () => {
    const wrapped = Object.assign(
      new Error(
        'Failed query: select "id", "name" from "users" where "users"."id" = $1 limit $2',
      ),
      {
        cause: Object.assign(new Error("Connection terminated unexpectedly"), {
          code: "ECONNRESET",
        }),
      },
    );
    selectLimit.mockRejectedValue(wrapped);
    const { logger } = await import("@/lib/logger");
    const { ensureCaptainProfileShellSafe } = await import(
      "./ensure-captain-profile"
    );

    await expect(ensureCaptainProfileShellSafe("user-fail")).resolves.toBe(
      false,
    );
    expect(logger.error).toHaveBeenCalledWith(
      "profile.ensure_shell_failed",
      expect.objectContaining({
        userId: "user-fail",
        code: "ECONNRESET",
        message: expect.stringContaining("Connection terminated unexpectedly"),
      }),
    );
  });
});

describe("isProfileShellFkError", () => {
  it("detects the production onboarding FK message", async () => {
    const { isProfileShellFkError } = await import("./ensure-captain-profile");
    const err = new Error(
      'Failed query: insert into "user_settings" ... on conflict',
    );
    Object.assign(err, {
      cause: new Error(
        'insert or update on table "user_settings" violates foreign key constraint "user_settings_user_id_profiles_id_fk"',
      ),
    });
    expect(isProfileShellFkError(err)).toBe(true);
  });

  it("ignores unrelated errors", async () => {
    const { isProfileShellFkError } = await import("./ensure-captain-profile");
    expect(isProfileShellFkError(new Error("connection timeout"))).toBe(false);
  });
});

describe("withEnsuredUserSettingsWrite", () => {
  beforeEach(() => {
    valuesCalls.length = 0;
    conflictCalls.length = 0;
    selectLimit.mockReset();
    selectLimit.mockResolvedValue([{ id: "user-live", name: "Live" }]);
    withUserDbMock.mockReset();
    withUserDbMock.mockImplementation(
      async (_userId: string, fn: (db: unknown) => Promise<unknown>) => fn({}),
    );
  });

  it("retries once after a profile FK failure", async () => {
    const { withEnsuredUserSettingsWrite } = await import(
      "./ensure-captain-profile"
    );

    const fkError = new Error(
      'Failed query: insert into "user_settings"',
    ) as Error & { cause: Error };
    fkError.cause = new Error(
      'violates foreign key constraint "user_settings_user_id_profiles_id_fk"',
    );

    let attempts = 0;
    withUserDbMock.mockImplementation(async () => {
      attempts += 1;
      if (attempts === 1) throw fkError;
      return "ok";
    });

    const result = await withEnsuredUserSettingsWrite(
      "user-fk-retry",
      async () => "ok",
    );

    expect(result).toBe("ok");
    expect(attempts).toBe(2);
  });

  it("throws CaptainAccountGoneError for deleted accounts before write", async () => {
    selectLimit.mockResolvedValue([]);
    const { withEnsuredUserSettingsWrite, CaptainAccountGoneError } =
      await import("./ensure-captain-profile");

    await expect(
      withEnsuredUserSettingsWrite("gone-account", async () => "nope"),
    ).rejects.toBeInstanceOf(CaptainAccountGoneError);
    expect(withUserDbMock).not.toHaveBeenCalled();
  });

  it("does not retry non-FK errors", async () => {
    const { withEnsuredUserSettingsWrite } = await import(
      "./ensure-captain-profile"
    );

    let attempts = 0;
    withUserDbMock.mockImplementation(async () => {
      attempts += 1;
      throw new Error("connection timeout");
    });

    await expect(
      withEnsuredUserSettingsWrite("user-timeout", async () => "nope"),
    ).rejects.toThrow("connection timeout");
    expect(attempts).toBe(1);
  });
});
