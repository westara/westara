import { beforeEach, describe, expect, it, vi } from "vitest";

const extrasMock = vi.hoisted(() => ({
  liveBookSources: { ais: false, etoro: false, wealthapi: false, ibkr: false },
  hasWatchOnly: false,
}));

vi.mock("@/lib/captain/accounts/account-link-extras", () => ({
  loadAccountLinkExtras: async (
    _db: unknown,
    _userIds: string[],
    accountIds: string[],
  ) => new Map(accountIds.map((id) => [id, { ...extrasMock }])),
}));

// Stand-in seal so the tests can see which value was sealed.
vi.mock("@/lib/captain/crypto/household-envelope", () => ({
  encryptHouseholdBookField: async (_householdId: string, value: unknown) =>
    typeof value === "string" && value.trim() ? `enc:book:v1:${value}` : null,
}));

import { DomainError } from "@/lib/api/domain-error-shared";
import { accountIbanUpdates } from "@/lib/captain/accounts/accounts-settings-iban-write";
import type { CaptainDb } from "@/lib/db/with-user";

const db = {} as CaptainDb;
const HOUSEHOLD = "11111111-1111-4111-8111-111111111111";
const FULL = "DE89370400440532013000";

function run(
  patch: Parameters<typeof accountIbanUpdates>[1]["patch"],
  target: Partial<Parameters<typeof accountIbanUpdates>[1]["target"]> = {},
) {
  return accountIbanUpdates(db, {
    userId: "user-1",
    accountId: "acc-1",
    target: {
      connectionStatus: "manual",
      householdId: HOUSEHOLD,
      iban: `enc:book:v1:${FULL}`,
      ...target,
    },
    patch,
  });
}

beforeEach(() => {
  extrasMock.liveBookSources = {
    ais: false,
    etoro: false,
    wealthapi: false,
    ibkr: false,
  };
  extrasMock.hasWatchOnly = false;
});

describe("accountIbanUpdates: Remove IBAN", () => {
  it("manual account: sets iban null and leaves ibanLast4 untouched", async () => {
    const updates = await run({ removeFullIban: true });
    expect(updates).toEqual({ iban: null });
    expect("ibanLast4" in updates).toBe(false);
  });

  it("is idempotent on a row that has no full IBAN", async () => {
    expect(await run({ removeFullIban: true }, { iban: null })).toEqual({
      iban: null,
    });
  });

  it("does not re-seal a legacy plaintext IBAN it was asked to remove", async () => {
    expect(await run({ removeFullIban: true }, { iban: FULL })).toEqual({
      iban: null,
    });
  });

  it("refuses a bank-linked account with 409 IBAN_REMOVE_NOT_MANUAL", async () => {
    extrasMock.liveBookSources.ais = true;
    const err = await run({ removeFullIban: true }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DomainError);
    expect((err as DomainError).code).toBe("IBAN_REMOVE_NOT_MANUAL");
    expect((err as DomainError).httpStatus).toBe(409);
  });

  it("refuses a connected status even without a live map entry", async () => {
    await expect(
      run({ removeFullIban: true }, { connectionStatus: "connected" }),
    ).rejects.toThrow("IBAN_REMOVE_NOT_MANUAL");
  });
});

describe("accountIbanUpdates: typed IBAN", () => {
  it("account form: last four digits drop the stored full IBAN and keep last4", async () => {
    expect(await run({ iban: "8862", ibanEntry: "manual" })).toEqual({
      iban: null,
      ibanLast4: "8862",
    });
  });

  it("provider paths stay strict: last-4-only input is INVALID_IBAN", async () => {
    await expect(run({ iban: "8862" })).rejects.toThrow("INVALID_IBAN");
  });

  it("a full IBAN is sealed when the household has the book envelope", async () => {
    expect(
      await run({ iban: "de89 3704 0044 0532 0130 00", ibanEntry: "manual" }),
    ).toEqual({ iban: `enc:book:v1:${FULL}`, ibanLast4: "3000" });
  });

  it("a row without a household stores the full IBAN as is", async () => {
    expect(
      await run({ iban: FULL, ibanEntry: "manual" }, { householdId: null }),
    ).toEqual({ iban: FULL, ibanLast4: "3000" });
  });

  it("an unrelated edit still re-seals a legacy plaintext IBAN", async () => {
    expect(await run({}, { iban: FULL })).toEqual({
      iban: `enc:book:v1:${FULL}`,
    });
  });
});
