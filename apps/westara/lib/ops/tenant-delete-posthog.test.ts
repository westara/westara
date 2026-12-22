import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const deletePosthog = vi.fn();
vi.mock("@/lib/analytics/posthog-person-delete", () => ({
  deletePosthogPersonsForAccount: (...a: unknown[]) => deletePosthog(...a),
}));

const selectResults: unknown[][] = [];
function db() {
  const c: Record<string, unknown> = {};
  for (const m of ["select", "from", "innerJoin", "update", "set", "delete"]) {
    c[m] = () => c;
  }
  c.where = () => {
    const result = selectResults.shift() ?? [];
    return Object.assign(Promise.resolve(result), {
      limit: async () => result,
    });
  };
  c.transaction = async (fn: (tx: unknown) => unknown) => fn(c);
  return c;
}
vi.mock("@/lib/db", () => ({
  withServiceDb: vi.fn(async (fn: (d: unknown) => unknown) => fn(db())),
  withOwnerDb: vi.fn(async (fn: (d: unknown) => unknown) => fn(db())),
}));
vi.mock("@/lib/billing/archive-household-billing", () => ({
  archiveHouseholdBillingSnapshot: vi.fn(),
  purgeOperationalHouseholdBilling: vi.fn(),
}));
vi.mock("@/lib/billing/cancel-household-subscription", () => ({
  cancelHouseholdStripeSubscription: vi.fn(),
}));
vi.mock("@/lib/captain/comms/notes-consent-retention", () => ({
  releaseNotesConsentProofForAccountDelete: vi.fn(),
}));
vi.mock("@/lib/captain/crypto/rekey-household-book-before-delete", () => ({
  rekeyHouseholdBookBeforeDelete: vi.fn(),
}));
vi.mock("@/lib/captain/profile/account-delete-email", () => ({
  safeCaptureAccountDeleteMailContext: vi.fn(async () => null),
  safeNotifyAccountDeleted: vi.fn(),
}));
vi.mock("@/lib/ops/staff-roles", () => ({
  isStaffUser: vi.fn(async () => false),
}));
vi.mock("@/lib/auth/token-version", () => ({
  bumpUserTokenVersion: vi.fn(),
  invalidateUserTokenVersionCache: vi.fn(),
}));

import {
  deleteOpsOwnerAccount,
  deleteOpsTenant,
} from "@/lib/ops/tenant-delete";

const HOUSEHOLD = {
  householdId: "h1",
  householdName: "Nest",
  ownerUserId: "owner1",
  ownerEmail: "o@b.de",
};

describe("ops deletes → PostHog", () => {
  beforeEach(() => {
    selectResults.length = 0;
    deletePosthog
      .mockReset()
      .mockResolvedValue({ outcome: "ok", queued: false });
  });

  it("deleteOpsTenant without owner delete still removes the household h_ id", async () => {
    selectResults.push([HOUSEHOLD]);
    const r = await deleteOpsTenant({
      actorUserId: "staff1",
      householdId: "h1",
      confirmEmail: "o@b.de",
      confirmPhrase: "DELETE",
      deleteOwnerAccount: false,
    });
    expect(r.ownerAccountDeleted).toBe(false);
    expect(deletePosthog).toHaveBeenCalledTimes(1);
    expect(deletePosthog).toHaveBeenCalledWith({
      userId: null,
      householdIds: ["h1"],
    });
  });

  it("deleteOpsTenant with owner delete removes u_ and h_ ids", async () => {
    selectResults.push([HOUSEHOLD], []);
    const r = await deleteOpsTenant({
      actorUserId: "staff1",
      householdId: "h1",
      confirmEmail: "o@b.de",
      confirmPhrase: "DELETE",
      deleteOwnerAccount: true,
    });
    expect(r.ownerAccountDeleted).toBe(true);
    expect(deletePosthog).toHaveBeenCalledWith({
      userId: "owner1",
      householdIds: ["h1"],
    });
  });

  it("deleteOpsOwnerAccount passes the (guard-empty) household ids", async () => {
    selectResults.push([{ id: "owner1", email: "o@b.de" }], []);
    await deleteOpsOwnerAccount({
      actorUserId: "staff1",
      ownerUserId: "owner1",
      confirmEmail: "o@b.de",
      confirmPhrase: "DELETE",
    });
    expect(deletePosthog).toHaveBeenCalledWith({
      userId: "owner1",
      householdIds: [],
    });
  });

  it("a PostHog failure does not block the ops delete", async () => {
    deletePosthog.mockResolvedValue({ outcome: "failed", queued: true });
    selectResults.push([HOUSEHOLD]);
    await expect(
      deleteOpsTenant({
        actorUserId: "staff1",
        householdId: "h1",
        confirmEmail: "o@b.de",
        confirmPhrase: "DELETE",
        deleteOwnerAccount: false,
      }),
    ).resolves.toMatchObject({ householdDeleted: true });
  });
});
