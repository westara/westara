/** A person's own account counts as activation; a repeat or a failure does not. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  activation: vi.fn(),
  create: vi.fn(),
  first: vi.fn(),
  canWrite: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({ getApiUserId: mocks.user }));
vi.mock("@/lib/onboarding/activation-analytics", () => ({
  recordRealDataActivation: mocks.activation,
}));
vi.mock("@/lib/captain/accounts", () => ({
  createAccountSettings: mocks.create,
  getAccountsSettings: vi.fn(),
}));
vi.mock("@/lib/captain/accounts/first-balance", () => ({
  createFirstBalanceAccount: mocks.first,
}));
vi.mock("@/lib/captain/import/import-copy-server", () => ({
  formatImportCashSnapshotErrorForLocale: () => "error",
}));
vi.mock("@/lib/household/write-access", () => ({
  assertCanWriteCaptainData: mocks.canWrite,
  mapHouseholdWriteError: () => null,
}));
vi.mock("@/lib/i18n/resolve-locale", () => ({
  resolveRequestLocale: async () => "en",
}));

const { POST: createAccount } = await import(
  "@/app/api/settings/accounts/route"
);
const { POST: firstBalance } = await import(
  "@/app/api/accounts/first-balance/route"
);

const post = (path: string, body: unknown) =>
  new Request(`https://app.example.com${path}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
const account = () =>
  createAccount(
    post("/api/settings/accounts", { name: "Giro", accountType: "bank_cash" }),
  );
const balance = () =>
  firstBalance(
    post("/api/accounts/first-balance", {
      name: "Giro",
      balanceEur: 120,
      asOfDate: "2026-12-29",
      idempotencyKey: "first-balance-1",
    }),
  );

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.user.mockResolvedValue("user-1");
  mocks.create.mockResolvedValue({ id: "acc-1" });
  mocks.first.mockResolvedValue({ account: {}, result: {}, created: true });
});

describe("activation by adding an account", () => {
  it("counts an account from the form, without its name", async () => {
    expect((await account()).status).toBe(201);
    expect(mocks.activation.mock.calls).toEqual([["user-1", "account"]]);
  });

  it("counts the first balance once, not its retry", async () => {
    expect((await balance()).status).toBe(201);
    mocks.first.mockResolvedValue({ account: {}, result: {}, created: false });
    expect((await balance()).status).toBe(200);
    expect(mocks.activation.mock.calls).toEqual([["user-1", "account"]]);
  });

  it("counts nothing when saving fails or nobody is signed in", async () => {
    mocks.create.mockRejectedValue(new Error("database away"));
    mocks.first.mockRejectedValue(new Error("database away"));
    expect((await account()).status).toBeGreaterThanOrEqual(400);
    expect((await balance()).status).toBeGreaterThanOrEqual(400);
    mocks.user.mockResolvedValue(null);
    expect((await account()).status).toBe(401);
    expect(mocks.activation).not.toHaveBeenCalled();
  });
});
