/**
 * Import account suggestion: IBAN, holder name, balance, remembered IBAN.
 * Synthetic values only. Names, IBANs and amounts below are made up.
 * The picker only preselects. The user can always pick another account.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resolveBankCsvImportAccountChoice } from "@/lib/captain/ai/bank-csv-import-session-shared";
import {
  BANK_IMPORT_PREFS_KEY,
  readBankImportPrefs,
  writeBankImportIbanMemory,
} from "@/lib/captain/budget/budget-bank-import-habit-shared";
import {
  type BankImportBalanceCandidate,
  pickClosestBalanceAccountId,
  pickExactBalanceAccountId,
} from "@/lib/captain/budget/budget-import-account-balance-shared";
import {
  BANK_IMPORT_IBAN_MEMORY_MAX,
  bankImportIbanMemoryKey,
  lookupBankImportIbanMemory,
  rememberBankImportIban,
} from "@/lib/captain/budget/budget-import-account-memory-shared";
import {
  type BankImportAccountOption,
  resolveBankImportAccountMatch,
} from "@/lib/captain/budget/budget-import-label-shared";

const FILE_IBAN = "DE89370400440532013000"; // tail 3000
const OTHER_IBAN = "DE02120300000000202051"; // tail 2051

function cash(
  id: string,
  name: string,
  extra: Partial<BankImportAccountOption> = {},
): BankImportAccountOption {
  return {
    id,
    name,
    accountType: "bank_cash",
    isActive: true,
    nativeCurrency: "EUR",
    ...extra,
  };
}

const file = (opening: number | null, closing: number | null) => ({
  opening,
  closing,
  currency: "EUR",
});

describe("IBAN beats name and balance", () => {
  const accounts = [
    cash("giro-iban", "Konto Alpha", {
      ibanLast4: "3000",
      nativeCashBalance: 10,
    }),
    // Same name as the file and the exact balance, but another IBAN tail.
    cash("giro-name", "Meine Muster", {
      ibanLast4: "2051",
      nativeCashBalance: 1000,
    }),
  ];

  it("picks the account that carries the file IBAN tail (last-4-only file label)", () => {
    const match = resolveBankImportAccountMatch({
      accounts,
      fileIban: "3000",
      fileAccountName: "Meine Muster",
      fileBalances: file(1000, 1000),
    });
    expect(match).toEqual({ id: "giro-iban", source: "iban_last4" });
  });

  it("an exact full IBAN on the account wins the same way", () => {
    const match = resolveBankImportAccountMatch({
      accounts: [
        cash("giro-full", "Konto Alpha", { iban: FILE_IBAN }),
        ...accounts.slice(1),
      ],
      fileIban: FILE_IBAN,
      fileAccountName: "Meine Muster",
      fileBalances: file(1000, 1000),
    });
    expect(match).toEqual({ id: "giro-full", source: "iban" });
  });
});

describe("holder name only", () => {
  it("suggests the account whose name equals the file's holder name", () => {
    const match = resolveBankImportAccountMatch({
      accounts: [cash("a", "Meine Muster"), cash("b", "Zweites Konto")],
      fileAccountName: "Meine Muster",
    });
    expect(match).toEqual({ id: "a", source: "name" });
  });
});

describe("balance", () => {
  // Card and Giro share the tail 3000 and the same plain name: only the
  // balance can tell them apart.
  const tied = [
    cash("giro", "Muster", { ibanLast4: "3000", nativeCashBalance: 2500.4 }),
    cash("zweit", "Muster", { ibanLast4: "3000", nativeCashBalance: 90 }),
  ];

  it("a full file IBAN no account owns: the tail balance tie-break stays blank (zhRtbzA)", () => {
    expect(
      resolveBankImportAccountMatch({
        accounts: tied,
        fileIban: FILE_IBAN,
        fileAccountName: "Muster",
        fileBalances: file(2500.4, 2400),
      }),
    ).toEqual({ id: null, source: null });
  });

  it("breaks a tie on a shared IBAN tail by the closest balance (last-4-only file label)", () => {
    const match = resolveBankImportAccountMatch({
      accounts: tied,
      fileIban: "3000",
      fileAccountName: "Muster",
      fileBalances: file(2500.4, 2400),
    });
    expect(match).toEqual({ id: "giro", source: "balance" });
  });

  it("stays blank when the tie has no clearly closer balance", () => {
    const match = resolveBankImportAccountMatch({
      accounts: [
        cash("a", "Muster", { ibanLast4: "3000", nativeCashBalance: 100 }),
        cash("b", "Muster", { ibanLast4: "3000", nativeCashBalance: 110 }),
      ],
      fileIban: FILE_IBAN,
      fileAccountName: "Muster",
      fileBalances: file(105, 105),
    });
    expect(match).toEqual({ id: null, source: null });
  });

  it("suggests the one account with an exactly equal balance for a file without IBAN or name", () => {
    const match = resolveBankImportAccountMatch({
      accounts: [
        cash("a", "Konto A", { nativeCashBalance: 321.55 }),
        cash("b", "Konto B", { nativeCashBalance: 77 }),
      ],
      fileBalances: file(321.55, 300),
    });
    expect(match).toEqual({ id: "a", source: "balance" });
  });

  it("never matches the exact balance in another currency", () => {
    expect(
      pickExactBalanceAccountId(
        [{ id: "a", balance: 321.55, currency: "USD" }],
        file(321.55, 300),
      ),
    ).toBeNull();
  });

  it("never matches a zero balance", () => {
    expect(
      pickExactBalanceAccountId(
        [{ id: "a", balance: 0, currency: "EUR" }],
        file(0, 0),
      ),
    ).toBeNull();
  });

  it("is not a match when two accounts hold the same balance", () => {
    const twins: BankImportBalanceCandidate[] = [
      { id: "a", balance: 50, currency: "EUR" },
      { id: "b", balance: 50, currency: "EUR" },
    ];
    expect(pickExactBalanceAccountId(twins, file(50, 40))).toBeNull();
    expect(pickClosestBalanceAccountId(twins, file(50, 40))).toBeNull();
  });

  it("a file with an unmatched IBAN is not matched by balance (it is a new account)", () => {
    const match = resolveBankImportAccountMatch({
      accounts: [
        cash("a", "Konto A", { ibanLast4: "2051", nativeCashBalance: 500 }),
      ],
      fileIban: FILE_IBAN,
      fileBalances: file(500, 500),
    });
    expect(match.id).toBeNull();
    expect(match.source).toBe("create_from_file");
  });
});

describe("no signal", () => {
  it("suggests nothing when name, IBAN and balance all miss and several accounts exist", () => {
    const match = resolveBankImportAccountMatch({
      accounts: [
        cash("a", "Konto A", { nativeCashBalance: 10 }),
        cash("b", "Konto B", { nativeCashBalance: 20 }),
      ],
      fileAccountName: "Unbekannt",
      fileBalances: file(999, 999),
    });
    expect(match).toEqual({ id: null, source: null });
  });
});

describe("remembered IBAN", () => {
  // Two accounts share the tail and the name. Without a memory: blank.
  const shared = [
    cash("giro", "Muster", { ibanLast4: "3000" }),
    cash("karte", "Muster", { ibanLast4: "3000" }),
  ];

  it("blank before the user confirmed anything", () => {
    expect(
      resolveBankImportAccountMatch({
        accounts: shared,
        fileIban: FILE_IBAN,
        fileAccountName: "Muster",
      }),
    ).toEqual({ id: null, source: null });
  });

  it("preselects the confirmed account on the next import of that IBAN", () => {
    const memory = rememberBankImportIban({}, FILE_IBAN, "karte");
    const match = resolveBankImportAccountMatch({
      accounts: shared,
      fileIban: FILE_IBAN,
      fileAccountName: "Muster",
      rememberedIbanAccountId: lookupBankImportIbanMemory(memory, FILE_IBAN),
    });
    expect(match).toEqual({ id: "karte", source: "remembered_iban" });
  });

  it("does not apply to another IBAN", () => {
    const memory = rememberBankImportIban({}, FILE_IBAN, "karte");
    expect(lookupBankImportIbanMemory(memory, OTHER_IBAN)).toBeNull();
  });

  it("ignores a remembered account that was deleted or deactivated", () => {
    const match = resolveBankImportAccountMatch({
      accounts: [
        cash("giro", "Muster", { ibanLast4: "3000" }),
        cash("alt", "Alt", { isActive: false }),
      ],
      fileIban: FILE_IBAN,
      fileAccountName: "Muster",
      rememberedIbanAccountId: "alt",
    });
    expect(match.source).not.toBe("remembered_iban");
  });

  it("ignores a memory whose account carries a different IBAN tail (full file IBAN: blank)", () => {
    expect(
      resolveBankImportAccountMatch({
        accounts: [
          cash("giro", "Muster", { ibanLast4: "3000" }),
          cash("fremd", "Fremd", { ibanLast4: "2051" }),
        ],
        fileIban: FILE_IBAN,
        rememberedIbanAccountId: "fremd",
      }),
    ).toEqual({ id: null, source: null });
  });

  it("ignores a memory whose account carries a different IBAN tail (last-4-only file label)", () => {
    const match = resolveBankImportAccountMatch({
      accounts: [
        cash("giro", "Muster", { ibanLast4: "3000" }),
        cash("fremd", "Fremd", { ibanLast4: "2051" }),
      ],
      fileIban: "3000",
      rememberedIbanAccountId: "fremd",
    });
    expect(match).toEqual({ id: "giro", source: "iban_last4" });
  });

  it("is not used for a file without an IBAN", () => {
    const match = resolveBankImportAccountMatch({
      accounts: shared,
      fileAccountName: "Muster",
      rememberedIbanAccountId: "karte",
    });
    expect(match.source).not.toBe("remembered_iban");
  });
});

describe("user override", () => {
  it("a picked account wins over the remembered suggestion", () => {
    const suggestion = resolveBankImportAccountMatch({
      accounts: [cash("giro", "Muster"), cash("karte", "Karte")],
      fileIban: FILE_IBAN,
      rememberedIbanAccountId: "karte",
    });
    expect(suggestion.id).toBe("karte");

    const choice = resolveBankCsvImportAccountChoice({
      hasCreateFromFileDraft: false,
      accountEdited: true,
      preferExistingAccount: false,
      matchSource: suggestion.source,
      accountDraft: "giro",
      autoImportAccountId: suggestion.id ?? "",
      optionIds: ["giro", "karte"],
    });
    expect(choice.importAccountId).toBe("giro");
    expect(choice.accountMatchFromFile).toBe(false);
  });

  it("without an edit the suggestion is what the picker shows", () => {
    const choice = resolveBankCsvImportAccountChoice({
      hasCreateFromFileDraft: false,
      accountEdited: false,
      preferExistingAccount: false,
      matchSource: "remembered_iban",
      accountDraft: "",
      autoImportAccountId: "karte",
      optionIds: ["giro", "karte"],
    });
    expect(choice.importAccountId).toBe("karte");
  });
});

describe("IBAN memory storage", () => {
  it("keeps a hash, never the IBAN", () => {
    const memory = rememberBankImportIban({}, FILE_IBAN, "karte");
    const stored = JSON.stringify(memory);
    expect(stored).not.toContain(FILE_IBAN);
    expect(stored).not.toContain("3000");
    expect(Object.keys(memory)[0]).toBe(bankImportIbanMemoryKey(FILE_IBAN));
  });

  it("treats spacing and case of the IBAN as the same IBAN", () => {
    expect(bankImportIbanMemoryKey("de89 3704 0044 0532 0130 00")).toBe(
      bankImportIbanMemoryKey(FILE_IBAN),
    );
  });

  it("remembers nothing for a missing IBAN or account", () => {
    expect(rememberBankImportIban({}, null, "karte")).toEqual({});
    expect(rememberBankImportIban({}, FILE_IBAN, "")).toEqual({});
  });

  it("a later confirmation replaces the earlier account", () => {
    const first = rememberBankImportIban({}, FILE_IBAN, "giro");
    const second = rememberBankImportIban(first, FILE_IBAN, "karte");
    expect(lookupBankImportIbanMemory(second, FILE_IBAN)).toBe("karte");
    expect(Object.keys(second)).toHaveLength(1);
  });

  it("drops the oldest entries past the cap", () => {
    let memory = {};
    for (let i = 0; i < BANK_IMPORT_IBAN_MEMORY_MAX + 5; i++) {
      memory = rememberBankImportIban(
        memory,
        `DE00000000000000${String(i).padStart(6, "0")}`,
        `acc-${i}`,
      );
    }
    expect(Object.keys(memory)).toHaveLength(BANK_IMPORT_IBAN_MEMORY_MAX);
    expect(
      lookupBankImportIbanMemory(memory, "DE00000000000000000000"),
    ).toBeNull();
    expect(
      lookupBankImportIbanMemory(
        memory,
        `DE00000000000000${String(BANK_IMPORT_IBAN_MEMORY_MAX + 4).padStart(6, "0")}`,
      ),
    ).toBe(`acc-${BANK_IMPORT_IBAN_MEMORY_MAX + 4}`);
  });
});

describe("writing the memory (only after a confirmed save)", () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    const localStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    };
    vi.stubGlobal("window", {
      localStorage,
      dispatchEvent: () => true,
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("nothing is stored until the save path calls it", () => {
    expect(readBankImportPrefs().ibanAccountMemory).toBeUndefined();
    expect(store.size).toBe(0);
  });

  it("stores IBAN → account as a hash after the save", () => {
    writeBankImportIbanMemory({ iban: FILE_IBAN }, "karte");
    const memory = readBankImportPrefs().ibanAccountMemory;
    expect(lookupBankImportIbanMemory(memory, FILE_IBAN)).toBe("karte");
    expect(store.get(BANK_IMPORT_PREFS_KEY)).not.toContain(FILE_IBAN);
  });

  it("keeps the other saved prefs", () => {
    store.set(BANK_IMPORT_PREFS_KEY, JSON.stringify({ lastAccountId: "giro" }));
    writeBankImportIbanMemory({ iban: FILE_IBAN }, "karte");
    expect(readBankImportPrefs().lastAccountId).toBe("giro");
  });

  it("skips a multi-account file and a missing account", () => {
    writeBankImportIbanMemory(
      { iban: FILE_IBAN, multiStatement: true },
      "karte",
    );
    writeBankImportIbanMemory({ iban: FILE_IBAN }, null);
    expect(store.size).toBe(0);
  });
});

describe("zhRtbzA full IBAN decides the import account", () => {
  // Synthetic, mod-97 valid. Giro and Termineinlage share the tail 8841.
  const GIRO_IBAN = "DE69999600000000008841";
  const TERM_IBAN = "DE03999600000820008841";
  const giroFull = cash("giro", "NB · VR Bank Giro · 8841", {
    iban: GIRO_IBAN,
  });
  const giroTail = cash("giro", "NB · VR Bank Giro · 8841", {
    ibanLast4: "8841",
  });
  const giroNone = cash("giro", "NB · VR Bank Giro · 8841");
  const termFull = cash("term", "NB · Termineinlage · 8841", {
    iban: TERM_IBAN,
  });
  const termTail = cash("term", "NB · Termineinlage · 8841", {
    ibanLast4: "8841",
  });
  const termNone = cash("term", "NB · Termineinlage · 8841");

  const pick = (
    accounts: BankImportAccountOption[],
    extra: Partial<Parameters<typeof resolveBankImportAccountMatch>[0]> = {},
  ) =>
    resolveBankImportAccountMatch({
      accounts,
      fileIban: GIRO_IBAN,
      fileAccountName: "VR Bank Giro",
      ...extra,
    });

  it("zhRtbzA happy: Giro file never lands on the Termineinlage", () => {
    expect(pick([giroFull, termFull])).toEqual({ id: "giro", source: "iban" });
    // Incident shapes: the Giro has no full IBAN, the Termineinlage has Y or a tail.
    for (const giro of [giroTail, giroNone]) {
      for (const term of [termFull, termTail, termNone]) {
        expect(pick([giro, term]).id).not.toBe("term");
        expect(pick([term, giro]).id).not.toBe("term");
      }
    }
    // Termineinlage alone with the shared tail: still no preselect.
    expect(pick([termTail]).id).toBeNull();
    expect(pick([termFull]).id).not.toBe("term");
  });

  it("zhRtbzA edge: Giro stores only the tail, file full IBAN: no preselect from the last 4", () => {
    expect(pick([giroTail, termTail])).toEqual({ id: null, source: null });
    expect(pick([giroTail, termFull])).toEqual({ id: null, source: null });
    expect(pick([giroTail])).toEqual({ id: null, source: null });
  });

  it("zhRtbzA edge: remembered IBAN pointing to a different full IBAN is skipped", () => {
    const match = pick([giroTail, termFull], {
      rememberedIbanAccountId: "term",
    });
    expect(match.id).not.toBe("term");
    expect(match.source).not.toBe("remembered_iban");
    // Remembered, tail-only account (unknown full IBAN, tail agrees) still works.
    expect(
      pick([giroTail, termFull], { rememberedIbanAccountId: "giro" }),
    ).toEqual({ id: "giro", source: "remembered_iban" });
    // Remembered, full IBAN equals the file IBAN.
    expect(
      pick([giroNone, termFull], { rememberedIbanAccountId: "giro" }).source,
    ).toBe("remembered_iban");
  });

  it("zhRtbzA edge: no other path returns an account with a different full IBAN", () => {
    const solo = cash("term", "VR Bank Giro", { iban: TERM_IBAN });
    for (const rememberedId of [null, "term"]) {
      const match = pick([solo], {
        rememberedId,
        fileBalances: file(1, 1),
      });
      expect(match.id).not.toBe("term");
    }
    expect(
      pick([cash("term", "VR Bank Giro", { iban: "DE42999600000000008842" })])
        .id,
    ).toBeNull();
  });

  it("zhRtbzA edge: the file IBAN equals exactly one full IBAN: preselected", () => {
    expect(pick([termFull, giroFull, termTail])).toEqual({
      id: "giro",
      source: "iban",
    });
  });

  it("zhRtbzA: a last-4-only file label keeps the tail match", () => {
    expect(
      resolveBankImportAccountMatch({
        accounts: [giroTail, cash("other", "Konto B", { ibanLast4: "2051" })],
        fileIban: "8841",
        fileAccountName: "VR Bank Giro",
      }).id,
    ).toBe("giro");
  });

  it("zhRtbzA: tailIsIdentity keeps the main behaviour for analyze evidence", () => {
    // Termineinlage alone, shared tail, file carries the Giro full IBAN.
    expect(pick([termTail], { tailIsIdentity: true })).toEqual({
      id: "term",
      source: "iban_last4",
    });
    expect(pick([termTail]).id).toBeNull();
  });
});
