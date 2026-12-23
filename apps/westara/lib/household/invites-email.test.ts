import { beforeEach, describe, expect, it, vi } from "vitest";

/** Results the fake DB hands out, one per awaited select, in order. */
const results: unknown[][] = [];
const inserts: unknown[] = [];
const updates: unknown[] = [];
/** Operation log: lock / select / insert / update, tagged tx or no-tx. */
const ops: string[] = [];
let failUpdates = false;

function fakeDb(inTx: boolean) {
  const tag = inTx ? "tx" : "db";
  const chain: Record<string, unknown> = {};
  for (const m of ["from", "innerJoin", "where", "limit", "returning"]) {
    chain[m] = () => chain;
  }
  chain.select = () => {
    ops.push(`${tag}:select`);
    return chain;
  };
  let failing = false;
  chain.update = () => {
    ops.push(`${tag}:update`);
    failing = failUpdates;
    return chain;
  };
  chain.set = (values: unknown) => {
    updates.push(values);
    return chain;
  };
  chain.execute = async () => {
    ops.push(`${tag}:lock`);
    return [];
  };
  chain.insert = () => ({
    values: (row: unknown) => {
      ops.push(`${tag}:insert`);
      inserts.push(row);
      return { returning: async () => [{ id: "inv-new" }] };
    },
  });
  // biome-ignore lint/suspicious/noThenProperty: thenable query builder fake
  chain.then = (
    resolve: (v: unknown) => unknown,
    reject: (e: unknown) => unknown,
  ) =>
    failing ? reject(new Error("db down")) : resolve(results.shift() ?? []);
  return chain;
}

vi.mock("@/lib/db", () => ({
  withServiceDb: async (fn: (db: unknown) => unknown) => fn(fakeDb(false)),
  withServiceDbTransaction: async (fn: (db: unknown) => unknown) =>
    fn(fakeDb(true)),
  withUserDb: async (_u: string, fn: (db: unknown) => unknown) =>
    fn(fakeDb(false)),
}));
let sovereignMode = true;
vi.mock("@/lib/deployment/mode", () => ({
  isSovereign: () => sovereignMode,
  isSaaS: () => !sovereignMode,
}));
vi.mock("@/lib/auth/household-invite-email", () => ({
  buildHouseholdInviteUrl: (baseUrl: string, token: string) =>
    `${baseUrl.replace(/\/$/, "")}/invite?token=${token}`,
  sendHouseholdInviteEmail: vi.fn(async () => {}),
  canSendHouseholdInviteEmail: vi.fn(() => true),
}));
vi.mock("@/lib/household/access", () => ({
  assertCanManageMembers: vi.fn(async () => "owner"),
  HouseholdAccessError: class extends Error {},
}));
vi.mock("@/lib/entitlements/enforce", () => ({
  assertHouseholdFeature: vi.fn(async () => {}),
  assertHouseholdQuota: vi.fn(async () => {}),
  entitlementHttpStatus: () => 403,
}));

import {
  canSendHouseholdInviteEmail,
  sendHouseholdInviteEmail,
} from "@/lib/auth/household-invite-email";
import {
  createHouseholdInvite,
  HouseholdInviteError,
  mapHouseholdServiceError,
} from "@/lib/household/invites";

const input = {
  actorUserId: "owner",
  householdId: "hh-1",
  email: "Partner@Example.com",
  role: "member" as const,
};

/** Selects inside the insert transaction: member, pending, household, inviter. */
function queueInviteSelects() {
  results.push([], [], [{ name: "Home" }], [{ displayName: "Ana" }]);
}

beforeEach(() => {
  results.length = 0;
  inserts.length = 0;
  updates.length = 0;
  ops.length = 0;
  failUpdates = false;
  sovereignMode = true;
  vi.mocked(sendHouseholdInviteEmail).mockReset();
  vi.mocked(sendHouseholdInviteEmail).mockResolvedValue(undefined);
  vi.mocked(canSendHouseholdInviteEmail).mockReset();
  vi.mocked(canSendHouseholdInviteEmail).mockReturnValue(true);
});

describe("createHouseholdInvite email delivery", () => {
  it("sends the invite and keeps it when the email goes out", async () => {
    queueInviteSelects();
    await expect(createHouseholdInvite(input)).resolves.toMatchObject({
      inviteId: "inv-new",
      emailSent: true,
      inviteUrl: expect.stringMatching(/\/invite\?token=[a-f0-9]{64}$/),
    });
    expect(inserts).toHaveLength(1);
    expect(updates).toHaveLength(0);
    expect(sendHouseholdInviteEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "partner@example.com",
        householdName: "Home",
        inviterName: "Ana",
      }),
    );
  });

  it("returns a copyable invite link without email on sovereign installs", async () => {
    vi.mocked(canSendHouseholdInviteEmail).mockReturnValue(false);
    queueInviteSelects();
    await expect(createHouseholdInvite(input)).resolves.toMatchObject({
      inviteId: "inv-new",
      emailSent: false,
      inviteUrl: expect.stringMatching(/\/invite\?token=[a-f0-9]{64}$/),
    });
    expect(inserts).toHaveLength(1);
    expect(sendHouseholdInviteEmail).not.toHaveBeenCalled();
  });

  it("refuses before writing anything on SaaS when no email provider is set up", async () => {
    sovereignMode = false;
    vi.mocked(canSendHouseholdInviteEmail).mockReturnValue(false);
    queueInviteSelects();
    const err = await createHouseholdInvite(input).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HouseholdInviteError);
    expect((err as HouseholdInviteError).code).toBe("EMAIL_NOT_CONFIGURED");
    expect(ops).toEqual([]);
    expect(inserts).toHaveLength(0);
    expect(sendHouseholdInviteEmail).not.toHaveBeenCalled();
  });

  it("revokes the new invite when the email fails, so the address can be invited again", async () => {
    vi.mocked(sendHouseholdInviteEmail).mockRejectedValue(
      new Error("Failed to send invite email"),
    );
    queueInviteSelects();
    const err = await createHouseholdInvite(input).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HouseholdInviteError);
    expect((err as HouseholdInviteError).code).toBe("EMAIL_SEND_FAILED");
    expect(inserts).toHaveLength(1);
    expect(ops.slice(-1)).toEqual(["db:update"]);
    expect(updates).toEqual([{ revokedAt: expect.any(Date) }]);
    expect((err as HouseholdInviteError).message).toContain(
      "no invite was saved",
    );
  });

  it("still reports the send failure when revoking the unsent invite fails too", async () => {
    vi.mocked(sendHouseholdInviteEmail).mockRejectedValue(
      new Error("Failed to send invite email"),
    );
    failUpdates = true;
    queueInviteSelects();
    const err = await createHouseholdInvite(input).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HouseholdInviteError);
    expect((err as HouseholdInviteError).code).toBe("EMAIL_SEND_FAILED");
    expect(ops.slice(-1)).toEqual(["db:update"]);
    // The invite is still pending, so the message must not say it is gone.
    expect((err as HouseholdInviteError).message).not.toContain(
      "no invite was saved",
    );
    expect((err as HouseholdInviteError).message).toContain(
      "Settings → Household",
    );
  });
});

describe("mapHouseholdServiceError email codes", () => {
  it("maps a missing provider to 503 with a stable code", () => {
    const mapped = mapHouseholdServiceError(
      new HouseholdInviteError("EMAIL_NOT_CONFIGURED", "x"),
    );
    expect(mapped).toMatchObject({
      status: 503,
      code: "INVITE_EMAIL_NOT_CONFIGURED",
    });
  });

  it("maps a failed send to 502 with a stable code", () => {
    const mapped = mapHouseholdServiceError(
      new HouseholdInviteError("EMAIL_SEND_FAILED", "x"),
    );
    expect(mapped).toMatchObject({
      status: 502,
      code: "INVITE_EMAIL_FAILED",
    });
  });

  it("leaves the duplicate mapping unchanged", () => {
    expect(
      mapHouseholdServiceError(new HouseholdInviteError("DUPLICATE", "dup")),
    ).toEqual({ status: 409, message: "dup" });
  });
});
