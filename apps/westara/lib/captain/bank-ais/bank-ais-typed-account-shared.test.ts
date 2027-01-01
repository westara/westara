import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getAccountsSettings: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/captain/accounts", () => ({
  getAccountsSettings: mocks.getAccountsSettings,
}));

import { aisRemoteMayBeTypedAccount } from "@/lib/captain/bank-ais/bank-ais-remote-rows";
import {
  BANK_AIS_PLAIN_GIRO_NAMES,
  type BankAisTypedAccountRow,
  bankAisIsTypedAccount,
} from "@/lib/captain/bank-ais/bank-ais-typed-account-shared";
import { buildBankAisMapDraftWithCash } from "@/lib/captain/bank-ais/bank-ais-ui-shared";

const typed: BankAisTypedAccountRow = {
  id: "typed",
  userId: "me",
  name: "Girokonto",
  accountType: "bank_cash",
  nativeCurrency: "EUR",
};
type Remote = Parameters<typeof buildBankAisMapDraftWithCash>[0][number];
const giro: Remote = {
  id: "giro",
  accountId: null,
  ibanMasked: "DE00••••0043",
  remoteKind: "cash",
  remoteDisplayName: "Kontokorrent",
  remoteHolderName: "Nina Beispiel",
  institutionName: "Musterbank",
};
const actor = { actorHolders: ["Nina Beispiel"], actorUserId: "me" };
const draftFor = (
  cash: BankAisTypedAccountRow[],
  remotes: Remote[] = [giro],
  options: Parameters<typeof buildBankAisMapDraftWithCash>[2] = actor,
) => buildBankAisMapDraftWithCash(remotes, cash, options);

const LINKED = { action: "link", accountId: "typed" };
const ASKS = { action: "link", accountId: null };
const CREATES = { action: "create", accountId: null };

describe("a typed account meets its bank", () => {
  it("links the one plainly named account instead of creating a second", () => {
    expect(draftFor([typed]).giro).toEqual(LINKED);
  });

  it("knows the first-balance name in every app language", async () => {
    for (const l of "da de el en es fr it nl pl pt ru".split(" ")) {
      const messages = (await import(`../../../messages/${l}.json`)).default;
      const name = messages.familyWealth.activationFirstBalanceName as string;
      expect(BANK_AIS_PLAIN_GIRO_NAMES.has(name.toLocaleLowerCase()), l).toBe(
        true,
      );
    }
  });

  it("links the account that names the bank among several", () => {
    const other = { ...typed, id: "other", name: "Zweitkonto" };
    expect(
      draftFor([other, { ...typed, name: "Musterbank Giro" }]).giro,
    ).toEqual(LINKED);
    expect(
      draftFor([
        other,
        { ...typed, name: "Alltag", institutionName: "Musterbank" },
      ]).giro,
    ).toEqual(LINKED);
  });

  it("asks when the account may belong to another bank", () => {
    expect(draftFor([{ ...typed, name: "Beispielbank" }]).giro).toEqual(ASKS);
    expect(
      draftFor([{ ...typed, institutionName: "Beispielbank" }]).giro,
    ).toEqual(ASKS);
  });

  it("asks when several typed accounts could be it", () => {
    expect(draftFor([typed, { ...typed, id: "second" }]).giro).toEqual(ASKS);
  });

  it("asks for each of two bank accounts and never links both to one", () => {
    const draft = draftFor([typed], [giro, { ...giro, id: "giro-2" }]);
    expect(draft.giro).toEqual(ASKS);
    expect(draft["giro-2"]).toEqual(ASKS);
  });

  it("asks when the typed account is not in euros", () => {
    expect(draftFor([{ ...typed, nativeCurrency: "CHF" }]).giro).toEqual(ASKS);
  });

  it("asks for a joint account", () => {
    expect(
      draftFor(
        [typed],
        [{ ...giro, remoteHolderName: "Nina Beispiel und Ole Beispiel" }],
      ).giro,
    ).toEqual(ASKS);
  });

  it("creates for someone else's bank account beside an own one", () => {
    const draft = draftFor(
      [typed],
      [giro, { ...giro, id: "proxy", remoteHolderName: "Paul Fremd" }],
    );
    expect(draft.giro).toEqual(LINKED);
    expect(draft.proxy).toEqual(CREATES);
  });

  it.each<[string, Partial<BankAisTypedAccountRow>]>([
    ["another number", { ibanLast4: "9999" }],
    ["a stored full number", { hasStoredFullIban: true }],
    ["another bank link", { hasBankLink: true }],
    ["a broker link", { hasWealthapiConnect: true }],
    ["the wallet for cash", { isPortemonnaie: true }],
    ["an archived account", { isActive: false }],
    ["a savings account by name", { name: "Tagesgeld", savingsAccount: true }],
    ["a partner's account", { userId: "partner" }],
    ["another owner's name", { ownerLabel: "Ole Beispiel" }],
    ["a depot", { accountType: "bank_portfolio" }],
  ])("never touches %s", (_label, patch) => {
    expect(draftFor([{ ...typed, ...patch }]).giro).toEqual(CREATES);
  });

  it("matches savings only with savings", () => {
    const savings: Remote = {
      ...giro,
      remoteKind: "savings",
      remoteDisplayName: "Tagesgeld",
    };
    expect(draftFor([typed], [savings]).giro).toEqual(CREATES);
    expect(
      draftFor(
        [{ ...typed, name: "Tagesgeld", savingsAccount: true }],
        [savings],
      ).giro,
    ).toEqual(LINKED);
  });

  // New cash accounts are saved with the switch on, so it proves nothing here.
  it("links a Girokonto that carries the default savings switch", () => {
    expect(draftFor([{ ...typed, savingsAccount: true }]).giro).toEqual(LINKED);
  });

  it("does not offer a flagged Girokonto for the bank's savings account", () => {
    const savings: Remote = {
      ...giro,
      remoteKind: "savings",
      remoteDisplayName: "Tagesgeld",
    };
    expect(
      draftFor([{ ...typed, savingsAccount: true }], [savings]).giro,
    ).toEqual(CREATES);
  });

  it("the number still decides first", () => {
    const known = {
      ...typed,
      id: "known",
      ibanLast4: "0043",
      ownerLabel: "Nina Beispiel",
    };
    expect(draftFor([typed, known]).giro).toEqual({
      action: "link",
      accountId: "known",
    });
  });

  it("a watch-only or portfolio row is not a typed account", () => {
    expect(bankAisIsTypedAccount(typed)).toBe(true);
    expect(bankAisIsTypedAccount({ ...typed, accountType: "btc_wallet" })).toBe(
      false,
    );
  });
});

describe("aisRemoteMayBeTypedAccount", () => {
  const remote = { kind: "cash" as const, currency: "EUR" };
  beforeEach(() => {
    mocks.getAccountsSettings.mockReset();
  });

  it("holds back the silent creation only when a typed account fits", async () => {
    mocks.getAccountsSettings.mockResolvedValue([typed]);
    expect(await aisRemoteMayBeTypedAccount("me", remote)).toBe(true);
    expect(mocks.getAccountsSettings).toHaveBeenCalledWith("me", {
      kind: "person",
      userId: "me",
    });
    expect(
      await aisRemoteMayBeTypedAccount("me", { ...remote, currency: "USD" }),
    ).toBe(false);
    expect(
      await aisRemoteMayBeTypedAccount("me", remote, new Set(["typed"])),
    ).toBe(false);
    mocks.getAccountsSettings.mockResolvedValue([]);
    expect(await aisRemoteMayBeTypedAccount("me", remote)).toBe(false);
  });

  it("asks when the accounts cannot be read", async () => {
    mocks.getAccountsSettings.mockRejectedValue(new Error("down"));
    expect(await aisRemoteMayBeTypedAccount("me", remote)).toBe(true);
  });

  it("does not look for cards", async () => {
    expect(await aisRemoteMayBeTypedAccount("me", { kind: "card" })).toBe(
      false,
    );
    expect(mocks.getAccountsSettings).not.toHaveBeenCalled();
  });
});
