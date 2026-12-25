/**
 * Card 353242427: the CAMT closing (CLBD) of an account's newest file is the
 * import default for that account's balance (switch starts on), for Giro
 * and card accounts, only on a full-IBAN match, and never from an older file.
 * The full-IBAN match is decided on the server (`fullIbanMatchAccountIds`
 * against `accounts.iban`); the browser only sees the matching account ids.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  bankImportFullIbanMatches,
  fullIbanMatchAccountIds,
} from "@/lib/captain/accounts/account-iban-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { formatBankImportSignedDifference } from "@/lib/captain/budget/bank-import-auto-stichtag-shared";
import {
  applyBankImportFleetCashSnapshot,
  bankImportAccountFullIbanMatched,
  bankImportFleetCashChangeLine,
  fetchBankImportFullIbanMatchAccountIds,
  resolveBankImportFleetCashEligibility,
  resolveBankImportFleetCashToggle,
} from "@/lib/captain/budget/bank-import-fleet-cash-shared";

/** Synthetic DE IBAN with valid mod-97 check digits. */
function synthIban(bankCode: string, accountNumber: string): string {
  const bban = `${bankCode}${accountNumber}`;
  let remainder = 0;
  for (const digit of `${bban}131400`) {
    remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return `DE${String(98 - remainder).padStart(2, "0")}${bban}`;
}

// Same last 4 (5790), different accounts, no card signal in the IBAN
// (made-up bank code; group digit 0 is not a cooperative bank).
const GIRO_IBAN = synthIban("99901234", "0000135790");
const OTHER_IBAN = synthIban("99901234", "0001135790");
// Synthetic VR-shaped pair sharing the tail 5790 (card signal "900…").
const VR_CARD = "DE21999600009000135790";
const VR_GIRO = "DE38999600000000135790";

const giro = {
  id: "acct-giro",
  name: "SYNTH Girokonto",
  accountType: "bank_cash",
  nativeCurrency: "EUR",
};
const card = {
  id: "acct-card",
  name: "SYNTH Kreditkarte",
  accountType: "bank_cash",
  nativeCurrency: "EUR",
};

const newestGiroFile = {
  accountId: giro.id,
  account: giro,
  closing: 1234.56,
  currency: "EUR",
  integrityStatus: "balanced" as const,
  periodEnd: "2026-11-30",
  fileAccountName: "SYNTH Girokonto",
  fileIban: GIRO_IBAN,
  fullIbanMatch: true,
  closingFromCamt: true,
  ledgerDatesKnown: true,
  storedOpeningAsOf: "2026-10-31",
  latestBookingDate: "2026-11-28",
};

const toggle = (
  eligibility: ReturnType<typeof resolveBankImportFleetCashEligibility>,
  rememberedPref?: boolean | null,
) =>
  resolveBankImportFleetCashToggle({
    eligibility,
    userEdited: false,
    userValue: false,
    rememberedPref,
  });

describe("bankImportFullIbanMatches", () => {
  it("matches only two valid, equal full IBANs (spacing and case ignored)", () => {
    expect(GIRO_IBAN.slice(-4)).toBe(OTHER_IBAN.slice(-4));
    expect(bankImportFullIbanMatches(GIRO_IBAN, GIRO_IBAN)).toBe(true);
    expect(
      bankImportFullIbanMatches(
        GIRO_IBAN.toLowerCase().replace(/(.{4})/g, "$1 "),
        GIRO_IBAN,
      ),
    ).toBe(true);
    expect(bankImportFullIbanMatches(GIRO_IBAN, OTHER_IBAN)).toBe(false);
    expect(bankImportFullIbanMatches(GIRO_IBAN, "5790")).toBe(false);
    expect(bankImportFullIbanMatches(GIRO_IBAN, null)).toBe(false);
    expect(bankImportFullIbanMatches(null, GIRO_IBAN)).toBe(false);
  });
});

describe("fullIbanMatchAccountIds (server side, against accounts.iban)", () => {
  const stored = [
    { id: "acct-giro", iban: GIRO_IBAN },
    { id: "acct-other", iban: OTHER_IBAN },
    { id: "acct-last4-only", iban: "5790" },
    { id: "acct-legacy", iban: "DE00 LEGACY" },
    { id: "acct-empty", iban: "" },
    { id: "acct-null", iban: null },
  ];

  it("returns only the account whose stored full IBAN equals the file's", () => {
    expect(fullIbanMatchAccountIds(GIRO_IBAN, stored)).toEqual(["acct-giro"]);
    expect(
      fullIbanMatchAccountIds(GIRO_IBAN.replace(/(.{4})/g, "$1 "), stored),
    ).toEqual(["acct-giro"]);
  });

  it("legacy, last-4-only or empty stored IBANs never match (no default)", () => {
    expect(
      fullIbanMatchAccountIds(synthIban("99901234", "0002135790"), stored),
    ).toEqual([]);
  });

  it("no valid file IBAN: nothing matches", () => {
    expect(fullIbanMatchAccountIds(null, stored)).toEqual([]);
    expect(fullIbanMatchAccountIds("5790", stored)).toEqual([]);
  });
});

describe("the client takes the match from the server, not AccountSettingsRow.iban", () => {
  // What the browser really holds: the settings DTO always sends iban: null.
  const dtoRow: Pick<AccountSettingsRow, "id" | "iban" | "ibanLast4"> = {
    id: giro.id,
    iban: null,
    ibanLast4: "5790",
  };

  it("DTO iban is null, so a browser-side compare can never turn the default on", () => {
    expect(bankImportFullIbanMatches(GIRO_IBAN, dtoRow.iban)).toBe(false);
  });

  it("server ids containing the selected account turn the default on", () => {
    const fullIbanMatch = bankImportAccountFullIbanMatched({
      accountId: dtoRow.id,
      creatingFromFile: false,
      matchAccountIds: [dtoRow.id],
    });
    expect(fullIbanMatch).toBe(true);
    const e = resolveBankImportFleetCashEligibility({
      ...newestGiroFile,
      fullIbanMatch,
    });
    expect(e.defaultOn).toBe(true);
    expect(toggle(e)).toBe(true);
  });

  it("pending/failed lookup, another account, or create-from-file: no default", () => {
    for (const input of [
      { accountId: dtoRow.id, creatingFromFile: false, matchAccountIds: null },
      { accountId: dtoRow.id, creatingFromFile: false, matchAccountIds: [] },
      {
        accountId: dtoRow.id,
        creatingFromFile: false,
        matchAccountIds: ["acct-card"],
      },
      {
        accountId: dtoRow.id,
        creatingFromFile: true,
        matchAccountIds: [dtoRow.id],
      },
      { accountId: "", creatingFromFile: false, matchAccountIds: [""] },
    ]) {
      const fullIbanMatch = bankImportAccountFullIbanMatched(input);
      expect(fullIbanMatch).toBe(false);
      expect(
        resolveBankImportFleetCashEligibility({
          ...newestGiroFile,
          fullIbanMatch,
        }).defaultOn,
      ).toBe(false);
    }
  });
});

describe("multi-account: a file for account A never defaults account B", () => {
  const stored = [
    { id: "acct-a", iban: GIRO_IBAN },
    { id: "acct-b", iban: OTHER_IBAN },
    { id: "acct-card", iban: VR_CARD },
  ];
  const matched = (accountId: string, ids: string[] | null) =>
    bankImportAccountFullIbanMatched({
      accountId,
      creatingFromFile: false,
      matchAccountIds: ids,
    });

  it("the server returns only A for A's file; selecting B gives no default", () => {
    const ids = fullIbanMatchAccountIds(GIRO_IBAN, stored);
    expect(ids).toEqual(["acct-a"]);
    expect(matched("acct-a", ids)).toBe(true);
    expect(matched("acct-b", ids)).toBe(false);
    expect(matched("acct-card", ids)).toBe(false);
    const onB = resolveBankImportFleetCashEligibility({
      ...newestGiroFile,
      accountId: "acct-b",
      fullIbanMatch: matched("acct-b", ids),
    });
    expect(onB.defaultOn).toBe(false);
    expect(toggle(onB)).toBe(false);
  });

  it("B's file defaults only B, never A", () => {
    const ids = fullIbanMatchAccountIds(OTHER_IBAN, stored);
    expect(ids).toEqual(["acct-b"]);
    expect(matched("acct-b", ids)).toBe(true);
    expect(matched("acct-a", ids)).toBe(false);
  });

  it("same full IBAN on two accounts: ambiguous, no default on either", () => {
    const ids = fullIbanMatchAccountIds(GIRO_IBAN, [
      ...stored,
      { id: "acct-a-copy", iban: GIRO_IBAN },
    ]);
    expect(ids).toEqual(["acct-a", "acct-a-copy"]);
    for (const id of ["acct-a", "acct-a-copy", "acct-b"]) {
      expect(matched(id, ids)).toBe(false);
      expect(
        resolveBankImportFleetCashEligibility({
          ...newestGiroFile,
          accountId: id,
          fullIbanMatch: matched(id, ids),
        }).defaultOn,
      ).toBe(false);
    }
  });

  it("a duplicate id in the response is still one account", () => {
    expect(matched("acct-a", ["acct-a", "acct-a"])).toBe(true);
  });
});

describe("fetchBankImportFullIbanMatchAccountIds", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });

  it("POSTs the file IBAN in the body (not the URL) and returns ids", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ ok: true, accountIds: [giro.id] }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      fetchBankImportFullIbanMatchAccountIds(GIRO_IBAN),
    ).resolves.toEqual([giro.id]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain("/api/settings/accounts/iban-match");
    expect(String(url)).not.toContain(GIRO_IBAN);
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ iban: GIRO_IBAN });
  });

  it("fails closed: an error or a bad body gives null (no default)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ error: "nope" }, 500)),
    );
    await expect(
      fetchBankImportFullIbanMatchAccountIds(GIRO_IBAN),
    ).resolves.toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ ok: true, accountIds: "x" })),
    );
    await expect(
      fetchBankImportFullIbanMatchAccountIds(GIRO_IBAN),
    ).resolves.toBeNull();
  });

  it("no valid file IBAN: no request at all", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      fetchBankImportFullIbanMatchAccountIds("5790"),
    ).resolves.toBeNull();
    await expect(
      fetchBankImportFullIbanMatchAccountIds(null),
    ).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("applyBankImportFleetCashSnapshot: requireFullIbanMatch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const okFetch = () =>
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, result: {} }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  const base = {
    accountId: giro.id,
    balanceEur: 1234.56,
    asOfDate: "2026-11-30",
    statementIban: GIRO_IBAN,
  };

  it("sends the flag only for a default-caused write", async () => {
    const fetchMock = okFetch();
    vi.stubGlobal("fetch", fetchMock);
    await applyBankImportFleetCashSnapshot({
      ...base,
      requireFullIbanMatch: true,
    });
    await applyBankImportFleetCashSnapshot(base);
    const bodies = fetchMock.mock.calls.map(([, init]) =>
      JSON.parse(String((init as RequestInit).body)),
    );
    expect(bodies[0].requireFullIbanMatch).toBe(true);
    expect("requireFullIbanMatch" in bodies[1]).toBe(false);
  });
});

describe("CLBD default on the newest file (card 353242427)", () => {
  it("newest CAMT CLBD on its full-IBAN Giro: eligible and the switch starts on", () => {
    const e = resolveBankImportFleetCashEligibility(newestGiroFile);
    expect(e.eligible).toBe(true);
    expect(e.defaultOn).toBe(true);
    expect(e.closing).toBe(1234.56);
    expect(e.asOfDate).toBe("2026-11-30");
    expect(toggle(e)).toBe(true);
  });

  it("a gap file still defaults on, but keeps requiresConfirm (Differenz stays visible)", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...newestGiroFile,
      integrityStatus: "gap",
    });
    expect(e.defaultOn).toBe(true);
    expect(e.requiresConfirm).toBe(true);
    expect(e.integrityStatus).toBe("gap");
  });

  it("the closing day needs no booking: period end beyond the last booking is fine", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...newestGiroFile,
      periodEnd: "2026-11-30",
      lastTxDate: "2026-11-12",
      latestBookingDate: "2026-11-12",
    });
    expect(e.asOfDate).toBe("2026-11-30");
    expect(e.defaultOn).toBe(true);
  });

  it("an intentional off (remembered false) beats the default; an edit beats both", () => {
    const e = resolveBankImportFleetCashEligibility(newestGiroFile);
    expect(toggle(e, false)).toBe(false);
    expect(toggle(e, null)).toBe(true);
    expect(
      resolveBankImportFleetCashToggle({
        eligibility: e,
        userEdited: true,
        userValue: false,
      }),
    ).toBe(false);
  });

  it("change line shows old balance, closing and difference", () => {
    const e = resolveBankImportFleetCashEligibility(newestGiroFile);
    const line = bankImportFleetCashChangeLine({
      toggleOn: toggle(e),
      currentBalance: 1000.16,
      nextBalance: e.closing,
      nextAsOf: e.asOfDate,
    });
    expect(line).toMatchObject({
      currentBalance: 1000.16,
      nextBalance: 1234.56,
      difference: 234.4,
    });
    expect(
      bankImportFleetCashChangeLine({
        toggleOn: true,
        currentBalance: 50,
        nextBalance: 49.6,
        nextAsOf: "2026-11-30",
      })?.difference,
    ).toBe(-0.4);
  });
});

describe("an older file never overwrites a newer balance", () => {
  it("statement older than the stored balance date: stale, no default, switch off", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...newestGiroFile,
      periodEnd: "2026-09-30",
      storedOpeningAsOf: "2026-10-31",
      latestBookingDate: "2026-09-29",
    });
    expect(e.eligible).toBe(false);
    expect(e.reason).toBe("stale_statement");
    expect(e.defaultOn).toBe(false);
    expect(toggle(e, true)).toBe(false);
  });

  it("statement older than a booking from a newer file: stale, no default", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...newestGiroFile,
      periodEnd: "2026-10-31",
      storedOpeningAsOf: null,
      latestBookingDate: "2026-11-28",
    });
    expect(e.eligible).toBe(false);
    expect(e.reason).toBe("stale_statement");
    expect(e.defaultOn).toBe(false);
    expect(toggle(e)).toBe(false);
  });

  it("ledger not loaded yet: not eligible, so no default either", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...newestGiroFile,
      ledgerDatesKnown: false,
    });
    expect(e.reason).toBe("unknown_ledger");
    expect(toggle(e)).toBe(false);
  });
});

describe("full IBAN must match (Giro and card share the last 4)", () => {
  it("same last 4, different full IBAN: the server returns no id, so no default", () => {
    const ids = fullIbanMatchAccountIds(OTHER_IBAN, [
      { id: giro.id, iban: GIRO_IBAN },
    ]);
    expect(ids).toEqual([]);
    const e = resolveBankImportFleetCashEligibility({
      ...newestGiroFile,
      fileIban: OTHER_IBAN,
      fullIbanMatch: bankImportAccountFullIbanMatched({
        accountId: giro.id,
        creatingFromFile: false,
        matchAccountIds: ids,
      }),
    });
    expect(e.defaultOn).toBe(false);
    expect(toggle(e)).toBe(false);
  });

  it("account with no full IBAN stored (last 4 only): no default", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...newestGiroFile,
      fullIbanMatch: false,
    });
    expect(e.eligible).toBe(true);
    expect(e.defaultOn).toBe(false);
    expect(toggle(e)).toBe(false);
  });

  it("file without an IBAN: no default", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...newestGiroFile,
      fileIban: null,
    });
    expect(e.defaultOn).toBe(false);
  });

  it("not the CAMT closing (typed manual or CSV printed figure): no default", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...newestGiroFile,
      closingFromCamt: false,
    });
    expect(e.eligible).toBe(true);
    expect(e.defaultOn).toBe(false);
  });

  it("zero closing still needs an intentional on", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...newestGiroFile,
      closing: 0,
    });
    expect(e.zeroClosing).toBe(true);
    expect(e.defaultOn).toBe(false);
  });
});

describe("card account gets its own card statement CLBD", () => {
  const cardFile = {
    ...newestGiroFile,
    accountId: card.id,
    account: card,
    closing: -321.09,
    fileAccountName: "MUSTER MAX",
    fileIban: VR_CARD,
    fullIbanMatch: true,
  };

  it("card CAMT on its own card account: default on, card confirm still required", () => {
    const e = resolveBankImportFleetCashEligibility(cardFile);
    expect(e.eligible).toBe(true);
    expect(e.defaultOn).toBe(true);
    expect(e.requiresCardConfirm).toBe(true);
    expect(e.closing).toBe(-321.09);
    expect(toggle(e)).toBe(true);
  });

  it("the Giro CAMT (same last 4) never stamps the card account", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...cardFile,
      closing: 800,
      fileIban: VR_GIRO,
    });
    expect(e.eligible).toBe(false);
    expect(e.reason).toBe("card_account");
    expect(toggle(e)).toBe(false);
  });

  it("the card CAMT never stamps the Giro (same last 4)", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...cardFile,
      accountId: giro.id,
      account: giro,
      fullIbanMatch: false,
    });
    expect(e.eligible).toBe(false);
    expect(e.reason).toBe("card_statement");
    expect(toggle(e)).toBe(false);
  });

  it("card account whose stored IBAN is the Giro's: no default", () => {
    expect(
      fullIbanMatchAccountIds(VR_CARD, [{ id: card.id, iban: VR_GIRO }]),
    ).toEqual([]);
    const e = resolveBankImportFleetCashEligibility({
      ...cardFile,
      fullIbanMatch: false,
    });
    expect(e.defaultOn).toBe(false);
  });

  it("an older card statement never overwrites the newer card balance", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...cardFile,
      periodEnd: "2026-09-30",
      latestBookingDate: "2026-09-29",
    });
    expect(e.reason).toBe("stale_statement");
    expect(e.defaultOn).toBe(false);
  });
});

describe("formatBankImportSignedDifference", () => {
  it("adds + to a gain and keeps the minus of a loss", () => {
    expect(formatBankImportSignedDifference(234.4, "de-DE")).toMatch(
      /^\+234,40/,
    );
    const loss = formatBankImportSignedDifference(-0.4, "de-DE");
    expect(loss.startsWith("+")).toBe(false);
    expect(loss).toMatch(/0,40/);
  });
});
