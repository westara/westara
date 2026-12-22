import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const deletePosthog = vi.fn();
vi.mock("@/lib/analytics/posthog-person-delete", () => ({
  deletePosthogPersonsForAccount: (...a: unknown[]) => deletePosthog(...a),
}));

let selectCall = 0;
function chain(result: unknown) {
  const c: Record<string, unknown> = {};
  for (const m of ["select", "from", "update", "set", "delete"]) c[m] = () => c;
  c.where = () =>
    Object.assign(Promise.resolve(result), { limit: async () => result });
  return c;
}
vi.mock("@/lib/db", () => ({
  withServiceDb: vi.fn(async (fn: (db: unknown) => unknown) => {
    selectCall += 1;
    const result =
      selectCall === 1
        ? [{ id: "u1", email: "a@b.de", passwordHash: null }]
        : [];
    return fn(chain(result));
  }),
  withOwnerDb: vi.fn(async (fn: (db: unknown) => unknown) => fn(chain([]))),
}));
vi.mock("@/lib/auth/password", () => ({ verifyPasswordSafe: vi.fn() }));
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

import { deleteCaptainAccount } from "@/lib/captain/profile/account-delete";
import { DELETE_ACCOUNT_CONFIRM_PHRASE } from "@/lib/captain/profile/data-danger-shared";

describe("deleteCaptainAccount → PostHog person deletion", () => {
  beforeEach(() => {
    selectCall = 0;
    deletePosthog.mockReset();
  });

  it("requests PostHog deletion for the deleted user", async () => {
    deletePosthog.mockResolvedValue({ attempted: true, ok: true });
    const r = await deleteCaptainAccount({
      userId: "u1",
      confirmEmail: "a@b.de",
      confirmPhrase: DELETE_ACCOUNT_CONFIRM_PHRASE,
    });
    expect(r.userId).toBe("u1");
    expect(deletePosthog).toHaveBeenCalledWith({
      userId: "u1",
      householdIds: [],
    });
  });

  it("still completes the deletion when PostHog fails", async () => {
    deletePosthog.mockResolvedValue({ attempted: true, ok: false });
    await expect(
      deleteCaptainAccount({
        userId: "u1",
        confirmEmail: "a@b.de",
        confirmPhrase: DELETE_ACCOUNT_CONFIRM_PHRASE,
      }),
    ).resolves.toMatchObject({ userId: "u1", redirectTo: "/login" });
  });
});
