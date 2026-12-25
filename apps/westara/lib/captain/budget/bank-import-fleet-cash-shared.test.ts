import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  applyBankImportFleetCashConfirmingStale,
  applyBankImportFleetCashSnapshot,
  bankImportFleetCashChangeLine,
  bankImportFleetCashHref,
  bankImportFleetCashReasonCopyKey,
  bankImportMayWriteFleetCash,
  bankImportSaveWouldProceed,
  cashSnapshotStaleRetryDecision,
  isIsoDateString,
  latestBankImportTxDate,
  normalizeMoneyCurrency,
  resolveBankImportFleetCashAsOfDate,
  resolveBankImportFleetCashEligibility,
  resolveBankImportFleetCashToggle,
  resolveManualStatementCurrency,
} from "@/lib/captain/budget/bank-import-fleet-cash-shared";
import { readFleetCashPrefForAccount } from "@/lib/captain/budget/budget-bank-import-habit-shared";

const cashAccount = {
  id: "acct-1",
  name: "Giro",
  accountType: "bank_cash",
  nativeCurrency: "EUR",
};

/** Loaded ledger with no bound newer than the 2026 statement dates in this file. */
const ledgerKnown = {
  ledgerDatesKnown: true as const,
  storedOpeningAsOf: "2023-01-01",
  latestBookingDate: "2023-01-01",
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2023-06-15T08:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("resolveBankImportFleetCashAsOfDate", () => {
  it("prefers period end, then last tx, and has no today fallback", () => {
    expect(
      resolveBankImportFleetCashAsOfDate({
        periodEnd: "2026-03-31",
        lastTxDate: "2026-03-28",
      }),
    ).toBe("2026-03-31");
    expect(
      resolveBankImportFleetCashAsOfDate({
        periodEnd: null,
        lastTxDate: "2026-03-28",
      }),
    ).toBe("2026-03-28");
    expect(
      resolveBankImportFleetCashAsOfDate({
        periodEnd: "bad",
        lastTxDate: null,
      }),
    ).toBeNull();
  });
});

describe("latestBankImportTxDate", () => {
  it("returns max ISO date", () => {
    expect(
      latestBankImportTxDate([
        { date: "2026-03-01" },
        { date: "2026-03-15" },
        { date: "not-a-date" },
        { date: "2026-02-28" },
      ]),
    ).toBe("2026-03-15");
    expect(latestBankImportTxDate([])).toBeNull();
  });
});

describe("normalizeMoneyCurrency / isIsoDateString", () => {
  it("normalizes currency codes", () => {
    expect(normalizeMoneyCurrency(" eur ")).toBe("EUR");
    expect(normalizeMoneyCurrency("")).toBeNull();
    expect(normalizeMoneyCurrency(null)).toBeNull();
  });
  it("validates ISO dates", () => {
    expect(isIsoDateString("2026-03-31")).toBe(true);
    expect(isIsoDateString("31.03.2026")).toBe(false);
  });
});

describe("resolveManualStatementCurrency", () => {
  it("prefers sole transaction currency over parse/account", () => {
    expect(
      resolveManualStatementCurrency({
        transactionCurrencies: ["usd", "USD"],
        parseCurrency: "EUR",
        accountCurrency: "EUR",
      }),
    ).toBe("USD");
  });

  it("returns null on mixed tx currencies", () => {
    expect(
      resolveManualStatementCurrency({
        transactionCurrencies: ["EUR", "USD"],
        parseCurrency: "EUR",
      }),
    ).toBeNull();
  });

  it("falls back parse then account when txs lack currency", () => {
    expect(
      resolveManualStatementCurrency({
        transactionCurrencies: [],
        parseCurrency: "CHF",
        accountCurrency: "EUR",
      }),
    ).toBe("CHF");
    expect(
      resolveManualStatementCurrency({
        transactionCurrencies: null,
        parseCurrency: null,
        accountCurrency: "eur",
      }),
    ).toBe("EUR");
  });
});

describe("resolveBankImportFleetCashEligibility", () => {
  it("is eligible and defaultOn stays off when balanced cash EUR + closing", () => {
    const e = resolveBankImportFleetCashEligibility({
      accountId: "acct-1",
      account: cashAccount,
      closing: 1234.56,
      currency: "EUR",
      integrityStatus: "balanced",
      periodEnd: "2026-03-31",
      ...ledgerKnown,
    });
    expect(e.eligible).toBe(true);
    expect(e.defaultOn).toBe(false);
    expect(e.requiresConfirm).toBe(false);
    expect(e.requiresCardConfirm).toBe(false);
    expect(e.closing).toBe(1234.56);
    expect(e.asOfDate).toBe("2026-03-31");
    expect(e.reason).toBeNull();
  });

  it("stays eligible when gap and defaultOn stays off", () => {
    const e = resolveBankImportFleetCashEligibility({
      accountId: "acct-1",
      account: cashAccount,
      closing: 100,
      currency: "EUR",
      integrityStatus: "gap",
      lastTxDate: "2026-03-20",
      ...ledgerKnown,
    });
    expect(e.eligible).toBe(true);
    expect(e.defaultOn).toBe(false);
    expect(e.requiresConfirm).toBe(true);
    expect(e.asOfDate).toBe("2026-03-20");
  });

  it("rejects non-cash, non-EUR, multi-statement, missing closing", () => {
    expect(
      resolveBankImportFleetCashEligibility({
        accountId: "d1",
        account: {
          id: "d1",
          name: "Depot",
          accountType: "brokerage",
          nativeCurrency: "EUR",
        },
        closing: 50,
        integrityStatus: "balanced",
      }).reason,
    ).toBe("not_cash");

    expect(
      resolveBankImportFleetCashEligibility({
        accountId: "acct-1",
        account: { ...cashAccount, nativeCurrency: "USD" },
        closing: 50,
        integrityStatus: "balanced",
      }).reason,
    ).toBe("not_eur");

    expect(
      resolveBankImportFleetCashEligibility({
        accountId: "acct-1",
        account: cashAccount,
        closing: 50,
        multiStatement: true,
        integrityStatus: "unknown",
      }).reason,
    ).toBe("multi_statement");

    expect(
      resolveBankImportFleetCashEligibility({
        accountId: "acct-1",
        account: cashAccount,
        closing: null,
        integrityStatus: "unknown",
      }).reason,
    ).toBe("no_closing");

    expect(
      resolveBankImportFleetCashEligibility({
        accountId: "acct-1",
        account: cashAccount,
        closing: -10,
        integrityStatus: "balanced",
        periodEnd: "2026-03-31",
        ...ledgerKnown,
      }),
    ).toMatchObject({
      eligible: true,
      reason: null,
      closing: -10,
      defaultOn: false,
    });

    expect(
      resolveBankImportFleetCashEligibility({
        accountId: "acct-1",
        account: {
          ...cashAccount,
          name: "MB · Kreditkartenkonto",
        },
        closing: 9_000.4,
        integrityStatus: "balanced",
      }).reason,
    ).toBe("card_account");

    expect(
      resolveBankImportFleetCashEligibility({
        accountId: null,
        account: cashAccount,
        closing: 10,
      }).reason,
    ).toBe("no_account");
  });

  it("allows zero closing with confirm (default off)", () => {
    const e = resolveBankImportFleetCashEligibility({
      accountId: "acct-1",
      account: cashAccount,
      closing: 0,
      currency: "EUR",
      integrityStatus: "balanced",
      periodEnd: "2026-03-31",
      ...ledgerKnown,
    });
    expect(e.eligible).toBe(true);
    expect(e.zeroClosing).toBe(true);
    expect(e.defaultOn).toBe(false);
    expect(e.requiresConfirm).toBe(true);
    expect(e.closing).toBe(0);
  });

  it("builds fleet cash deep link", () => {
    expect(bankImportFleetCashHref("acct-1")).toBe(
      "/fleet?view=cash&accountId=acct-1",
    );
  });

  it("maps reasons to copy keys", () => {
    expect(bankImportFleetCashReasonCopyKey("card_account")).toBe(
      "fleetCashCardAccount",
    );
    expect(bankImportFleetCashReasonCopyKey("card_statement")).toBe(
      "fleetCashCardStatement",
    );
    expect(bankImportFleetCashReasonCopyKey("no_closing")).toBe(
      "fleetCashNeedClosing",
    );
    expect(bankImportFleetCashReasonCopyKey("not_cash")).toBe(
      "fleetCashNeedCashAccount",
    );
    expect(bankImportFleetCashReasonCopyKey("multi_statement")).toBe(
      "fleetCashMultiStatement",
    );
  });

  it("allows missing currency as EUR-compatible", () => {
    const e = resolveBankImportFleetCashEligibility({
      accountId: "acct-1",
      account: { ...cashAccount, nativeCurrency: null },
      closing: 0.01,
      currency: null,
      integrityStatus: "balanced",
      periodEnd: "2026-01-31",
      ...ledgerKnown,
    });
    expect(e.eligible).toBe(true);
    expect(e.closing).toBe(0.01);
  });
});

describe("resolveBankImportFleetCashToggle", () => {
  const eligible = resolveBankImportFleetCashEligibility({
    accountId: "acct-1",
    account: cashAccount,
    closing: 10,
    integrityStatus: "balanced",
    periodEnd: "2026-01-31",
    ...ledgerKnown,
  });

  const gapEligible = resolveBankImportFleetCashEligibility({
    accountId: "acct-1",
    account: cashAccount,
    closing: 10,
    integrityStatus: "gap",
    periodEnd: "2026-01-31",
    ...ledgerKnown,
  });

  it("stays off when not edited and no pref", () => {
    expect(
      resolveBankImportFleetCashToggle({
        eligibility: eligible,
        userEdited: false,
        userValue: false,
      }),
    ).toBe(false);
  });

  it("uses user value when edited", () => {
    expect(
      resolveBankImportFleetCashToggle({
        eligibility: eligible,
        userEdited: true,
        userValue: false,
        rememberedPref: true,
      }),
    ).toBe(false);
  });

  it("respects rememberedPref false over balanced defaultOn", () => {
    expect(
      resolveBankImportFleetCashToggle({
        eligibility: eligible,
        userEdited: false,
        userValue: true,
        rememberedPref: false,
      }),
    ).toBe(false);
  });

  it("stays off for gap when no pref", () => {
    expect(
      resolveBankImportFleetCashToggle({
        eligibility: gapEligible,
        userEdited: false,
        userValue: false,
      }),
    ).toBe(false);
  });

  it("respects rememberedPref true when gap", () => {
    expect(
      resolveBankImportFleetCashToggle({
        eligibility: gapEligible,
        userEdited: false,
        userValue: false,
        rememberedPref: true,
      }),
    ).toBe(true);
  });

  it("forces false when not eligible", () => {
    expect(
      resolveBankImportFleetCashToggle({
        eligibility: {
          ...eligible,
          eligible: false,
          reason: "no_closing",
          defaultOn: true,
        },
        userEdited: true,
        userValue: true,
        rememberedPref: true,
      }),
    ).toBe(false);
  });
});

describe("bankImportSaveWouldProceed", () => {
  it("allows cash-only when all budget lines are dups", () => {
    expect(
      bankImportSaveWouldProceed({
        hasBudgetSavePlan: true,
        saveWouldChangeNothing: true,
        updateFleetCash: true,
        fleetCashEligible: true,
        hasAccountId: true,
      }),
    ).toBe(true);
  });

  it("blocks empty save without cash update", () => {
    expect(
      bankImportSaveWouldProceed({
        hasBudgetSavePlan: false,
        saveWouldChangeNothing: false,
        updateFleetCash: false,
        fleetCashEligible: false,
        hasAccountId: true,
      }),
    ).toBe(false);
    expect(
      bankImportSaveWouldProceed({
        hasBudgetSavePlan: true,
        saveWouldChangeNothing: true,
        updateFleetCash: false,
        fleetCashEligible: true,
        hasAccountId: true,
      }),
    ).toBe(false);
  });

  it("allows normal budget save", () => {
    expect(
      bankImportSaveWouldProceed({
        hasBudgetSavePlan: true,
        saveWouldChangeNothing: false,
        updateFleetCash: false,
        fleetCashEligible: false,
        hasAccountId: true,
      }),
    ).toBe(true);
  });

  it("blocks save when no cash account is linked", () => {
    expect(
      bankImportSaveWouldProceed({
        hasBudgetSavePlan: true,
        saveWouldChangeNothing: false,
        updateFleetCash: false,
        fleetCashEligible: false,
        hasAccountId: false,
      }),
    ).toBe(false);
  });
});

describe("T1 fleet cash eligibility", () => {
  const base = {
    accountId: "acct-1",
    account: cashAccount,
    closing: 80,
    currency: "EUR",
    integrityStatus: "balanced" as const,
    periodEnd: "2023-08-31",
    ledgerDatesKnown: true,
    storedOpeningAsOf: "2023-08-01",
    latestBookingDate: "2023-08-18",
  };

  it("writes cash only when the budget persist failed count is 0", () => {
    expect(
      bankImportMayWriteFleetCash({ persistedBudget: true, failed: 0 }),
    ).toBe(true);
    expect(
      bankImportMayWriteFleetCash({ persistedBudget: true, failed: 2 }),
    ).toBe(false);
    expect(
      bankImportMayWriteFleetCash({ persistedBudget: false, failed: 0 }),
    ).toBe(true);
  });

  it("statement 31.07.2023 vs stored opening 31.08.2023 is stale", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...base,
      periodEnd: "2023-07-31",
      storedOpeningAsOf: "2023-08-31",
      latestBookingDate: null,
    });
    expect(e.eligible).toBe(false);
    expect(e.reason).toBe("stale_statement");
  });

  it("older statement is not eligible", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...base,
      periodEnd: "2023-07-01",
    });
    expect(e.eligible).toBe(false);
    expect(e.reason).toBe("stale_statement");
    expect(bankImportFleetCashReasonCopyKey("stale_statement")).toBe(
      "fleetCashStale",
    );
    expect(
      resolveBankImportFleetCashToggle({
        eligibility: e,
        userEdited: false,
        userValue: false,
        rememberedPref: true,
      }),
    ).toBe(false);
  });

  it("newest statement with pref true is on", () => {
    const e = resolveBankImportFleetCashEligibility(base);
    expect(e.eligible).toBe(true);
    expect(e.defaultOn).toBe(false);
    expect(
      resolveBankImportFleetCashToggle({
        eligibility: e,
        userEdited: false,
        userValue: false,
        rememberedPref: true,
      }),
    ).toBe(true);
  });

  it("newest statement with no pref stays off", () => {
    const e = resolveBankImportFleetCashEligibility(base);
    expect(
      resolveBankImportFleetCashToggle({
        eligibility: e,
        userEdited: false,
        userValue: true,
      }),
    ).toBe(false);
  });

  it("zero closing stays off until the captain turns it on", () => {
    const e = resolveBankImportFleetCashEligibility({ ...base, closing: 0 });
    expect(e.eligible).toBe(true);
    expect(e.zeroClosing).toBe(true);
    expect(e.defaultOn).toBe(false);
  });

  it("pin:a card account is not eligible", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...base,
      account: { ...cashAccount, name: "SYNTH Kreditkarte" },
    });
    expect(e.reason).toBe("card_account");
    expect(e.eligible).toBe(false);
  });

  it("a card statement may stamp the matching card account, including a negative CLBD", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...base,
      account: { ...cashAccount, name: "SYNTH Kreditkarte" },
      fileAccountName: "SYNTH Kreditkarte",
      closing: -123.45,
    });
    expect(e.eligible).toBe(true);
    expect(e.reason).toBeNull();
    expect(e.closing).toBe(-123.45);
    expect(e.defaultOn).toBe(false);
    expect(e.requiresCardConfirm).toBe(true);
    expect(e.asOfDate).toBe("2023-08-31");
  });

  it("a Giro statement still must not stamp a card account", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...base,
      account: { ...cashAccount, name: "SYNTH Kreditkarte" },
      fileAccountName: "SYNTH Girokonto",
      closing: -123.45,
    });
    expect(e.eligible).toBe(false);
    expect(e.reason).toBe("card_account");
    expect(e.closing).toBeNull();
  });

  it("C387-3: a card statement must not stamp a Giro account", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...base,
      account: { ...cashAccount, name: "SYNTH Girokonto" },
      fileAccountName: "SYNTH Kreditkarte",
      closing: -123.45,
    });
    expect(e.eligible).toBe(false);
    expect(e.reason).toBe("card_statement");
    expect(e.closing).toBeNull();
  });

  it("C387-3: an omitted or unknown file name on a Giro account stays eligible as today", () => {
    const omitted = resolveBankImportFleetCashEligibility({
      ...base,
      account: { ...cashAccount, name: "SYNTH Girokonto" },
      closing: 1234.56,
    });
    expect(omitted.eligible).toBe(true);
    expect(omitted.reason).toBeNull();

    const unknown = resolveBankImportFleetCashEligibility({
      ...base,
      account: { ...cashAccount, name: "SYNTH Girokonto" },
      fileAccountName: "SYNTH Konto",
      closing: 1234.56,
    });
    expect(unknown.eligible).toBe(true);
    expect(unknown.reason).toBeNull();
  });

  it("C387-3: a card statement on a different card account is still eligible without an IBAN (name it; no last-4 match here)", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...base,
      account: { ...cashAccount, name: "SYNTH Kreditkarte 0001" },
      fileAccountName: "SYNTH Kreditkarte 0002",
      closing: -123.45,
    });
    expect(e.eligible).toBe(true);
    expect(e.reason).toBeNull();
  });

  it("no statement date is not eligible", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...base,
      periodEnd: null,
      lastTxDate: null,
    });
    expect(e.eligible).toBe(false);
    expect(e.reason).toBe("no_statement_date");
    expect(e.asOfDate).toBeNull();
  });

  it("unknown ledger dates stay off", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...base,
      ledgerDatesKnown: false,
    });
    expect(e.reason).toBe("unknown_ledger");
  });

  it("shows the before and after line only when the toggle would change the snapshot", () => {
    expect(
      bankImportFleetCashChangeLine({
        toggleOn: true,
        currentBalance: 10,
        currentAsOf: "2023-08-01",
        nextBalance: 80,
        nextAsOf: "2023-08-31",
      }),
    ).toEqual({
      currentBalance: 10,
      currentAsOf: "2023-08-01",
      nextBalance: 80,
      nextAsOf: "2023-08-31",
      difference: 70,
    });
    expect(
      bankImportFleetCashChangeLine({
        toggleOn: false,
        currentBalance: 10,
        currentAsOf: "2023-08-01",
        nextBalance: 80,
        nextAsOf: "2023-08-31",
      }),
    ).toBeNull();
  });
});

describe("T3 per-account fleet cash pref", () => {
  it("account A true does not turn account B on, and the legacy global key is ignored", () => {
    const prefs = {
      updateFleetCash: true,
      updateFleetCashByAccount: { "acct-a": true },
    };
    expect(readFleetCashPrefForAccount("acct-a", prefs)).toBe(true);
    expect(readFleetCashPrefForAccount("acct-b", prefs)).toBeNull();
    expect(
      readFleetCashPrefForAccount("acct-b", { updateFleetCash: true }),
    ).toBe(null);
  });

  it("legacy global true + a new account → switch stays OFF", () => {
    const eligibility = resolveBankImportFleetCashEligibility({
      accountId: "acct-new",
      account: { ...cashAccount, id: "acct-new" },
      closing: 50,
      currency: "EUR",
      integrityStatus: "balanced",
      periodEnd: "2023-08-31",
      ledgerDatesKnown: true,
      latestBookingDate: "2023-08-30",
    });
    expect(eligibility.eligible).toBe(true);
    expect(
      resolveBankImportFleetCashToggle({
        eligibility,
        userEdited: false,
        userValue: false,
        rememberedPref: readFleetCashPrefForAccount("acct-new", {
          updateFleetCash: true,
        }),
      }),
    ).toBe(false);
  });

  it("pref true never applies to a non-eligible statement", () => {
    const eligibility = resolveBankImportFleetCashEligibility({
      accountId: "acct-1",
      account: cashAccount,
      closing: 50,
      integrityStatus: "balanced",
      periodEnd: null,
      lastTxDate: null,
      ledgerDatesKnown: true,
    });
    expect(
      resolveBankImportFleetCashToggle({
        eligibility,
        userEdited: false,
        userValue: false,
        rememberedPref: true,
      }),
    ).toBe(false);
  });
});

describe("T1 latest booking date", () => {
  it("a statement older than the account's latest loaded booking is stale", () => {
    const e = resolveBankImportFleetCashEligibility({
      accountId: "acct-1",
      account: cashAccount,
      closing: 50,
      integrityStatus: "balanced",
      periodEnd: "2023-08-31",
      ledgerDatesKnown: true,
      latestBookingDate: "2023-09-02",
    });
    expect(e).toMatchObject({ eligible: false, reason: "stale_statement" });
  });

  it("same date as the latest booking is eligible", () => {
    const e = resolveBankImportFleetCashEligibility({
      accountId: "acct-1",
      account: cashAccount,
      closing: 50,
      integrityStatus: "balanced",
      periodEnd: "2023-08-31",
      ledgerDatesKnown: true,
      latestBookingDate: "2023-08-31",
    });
    expect(e.eligible).toBe(true);
  });

  it("change line without a stored date still shows current → new", () => {
    expect(
      bankImportFleetCashChangeLine({
        toggleOn: true,
        currentBalance: 10,
        currentAsOf: null,
        nextBalance: 80,
        nextAsOf: "2023-08-31",
      }),
    ).toEqual({
      currentBalance: 10,
      currentAsOf: null,
      nextBalance: 80,
      nextAsOf: "2023-08-31",
      difference: 70,
    });
    expect(
      bankImportFleetCashChangeLine({
        toggleOn: true,
        currentBalance: 80,
        currentAsOf: null,
        nextBalance: 80,
        nextAsOf: "2023-08-31",
      }),
    ).toBeNull();
  });
});

describe("H1c client 409 staleAsOf handling", () => {
  it("retries with force only after a 409 staleAsOf and an explicit confirm", () => {
    expect(
      cashSnapshotStaleRetryDecision({
        status: 409,
        code: "staleAsOf",
        confirmed: true,
      }),
    ).toBe("retry_force");
    expect(
      cashSnapshotStaleRetryDecision({
        status: 409,
        code: "staleAsOf",
        confirmed: false,
      }),
    ).toBe("stop");
    expect(
      cashSnapshotStaleRetryDecision({
        status: 422,
        code: "fxRateMissing",
        confirmed: true,
      }),
    ).toBe("stop");
    expect(
      cashSnapshotStaleRetryDecision({ status: 409, confirmed: true }),
    ).toBe("stop");
  });

  function jsonResponse(status: number, body: unknown): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  const input = {
    accountId: "acct-1",
    balanceEur: 80,
    asOfDate: "2023-08-01",
    fallbackError: "failed",
  };

  it("409 → confirm yes → second POST carries force: true", async () => {
    const bodies: unknown[] = [];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return bodies.length === 1
        ? jsonResponse(409, {
            code: "staleAsOf",
            error: "newer",
            message: "newer",
          })
        : jsonResponse(200, {
            ok: true,
            result: { balanceEur: 80, asOfDate: "2023-08-01" },
          });
    });
    vi.stubGlobal("fetch", fetchMock);
    const confirm = vi.fn(() => true);
    const result = await applyBankImportFleetCashConfirmingStale(
      input,
      confirm,
    );
    vi.unstubAllGlobals();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(result.ok).toBe(true);
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).not.toHaveProperty("force");
    expect(bodies[1]).toMatchObject({ force: true });
  });

  it("409 → confirm no → no second POST, error with code", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(409, { code: "staleAsOf", error: "newer" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await applyBankImportFleetCashConfirmingStale(
      input,
      () => false,
    );
    vi.unstubAllGlobals();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: false, code: "staleAsOf", status: 409 });
  });

  it("422 never asks and never forces", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(422, { error: "no fx" }));
    vi.stubGlobal("fetch", fetchMock);
    const confirm = vi.fn(() => true);
    const result = await applyBankImportFleetCashConfirmingStale(
      input,
      confirm,
    );
    vi.unstubAllGlobals();
    expect(confirm).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.ok).toBe(false);
  });
});

describe("Fleet cash uses the CAMT card signal (#392 S2-3, #359 S2-8)", () => {
  // Synthetic VR-shaped IBANs sharing the tail 5790.
  const VR_CARD = "DE21999600009000135790";
  const VR_GIRO = "DE38999600000000135790";
  const base = {
    accountId: "acct-1",
    account: cashAccount,
    closing: -42.1,
    currency: "EUR",
    integrityStatus: "balanced" as const,
    periodEnd: "2023-08-31",
    ledgerDatesKnown: true,
    storedOpeningAsOf: "2023-08-01",
    latestBookingDate: "2023-08-18",
    fileAccountName: "SYNTH Holder",
  };

  it("a 1-line holder-only card CAMT on a Giro is a card statement (no slip count needed)", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...base,
      account: { ...cashAccount, name: "SYNTH Girokonto" },
      fileIban: VR_CARD,
      statementCardSlips: false,
    });
    expect(e.eligible).toBe(false);
    expect(e.reason).toBe("card_statement");
  });

  it("the card CAMT may stamp its own card account", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...base,
      account: { ...cashAccount, name: "SYNTH Kreditkarte" },
      fileIban: VR_CARD,
    });
    expect(e.eligible).toBe(true);
    expect(e.requiresCardConfirm).toBe(true);
  });

  it("a Giro CAMT never stamps a card account, even on an explicit pick", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...base,
      account: { ...cashAccount, name: "SYNTH Kreditkarte" },
      fileIban: VR_GIRO,
      accountExplicit: true,
    });
    expect(e.eligible).toBe(false);
    expect(e.reason).toBe("card_account");
  });

  it("a Giro CAMT on the Giro stays eligible", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...base,
      closing: 80,
      fileIban: VR_GIRO,
    });
    expect(e.eligible).toBe(true);
  });

  it("#400 S2-1: a card-named file with a zero-padded group-6/9 IBAN may stamp its card account", () => {
    for (const fileIban of [
      "DE24999600000001234567", // group 6, zero-padded
      "DE13999900000000135790", // group 9, zero-padded
    ]) {
      const e = resolveBankImportFleetCashEligibility({
        ...base,
        account: { ...cashAccount, name: "SYNTH Kreditkarte" },
        fileAccountName: "SYNTH Kreditkarte",
        fileIban,
      });
      expect(e.eligible).toBe(true);
      expect(e.reason).toBeNull();
    }
  });

  it("#400 S2-1: a holder-only Giro CAMT (group 9, 0-prefix) still never stamps a card account", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...base,
      account: { ...cashAccount, name: "SYNTH Kreditkarte" },
      fileIban: "DE13999900000000135790",
    });
    expect(e.eligible).toBe(false);
    expect(e.reason).toBe("card_account");
  });

  it("#400 round 2 pin: a Giro-named file with card slips is not a card statement when the IBAN gives no signal", () => {
    // Behaviour change from S2-1: the file name decides before card slips.
    // Before, card slips alone made the file a card statement.
    for (const fileIban of [undefined, "DE89370400440532013000"]) {
      const e = resolveBankImportFleetCashEligibility({
        ...base,
        account: { ...cashAccount, name: "SYNTH Kreditkarte" },
        fileAccountName: "SYNTH Girokonto",
        statementCardSlips: true,
        fileIban,
      });
      expect(e.eligible).toBe(false);
      expect(e.reason).toBe("card_account");
    }
    // Holder-only file with card slips: slips still count (unchanged).
    const holder = resolveBankImportFleetCashEligibility({
      ...base,
      account: { ...cashAccount, name: "SYNTH Kreditkarte" },
      fileAccountName: "SYNTH Holder",
      statementCardSlips: true,
    });
    expect(holder.eligible).toBe(true);
  });

  it("the client sends the statement IBAN to the server", async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response(
          JSON.stringify({
            ok: true,
            result: { balanceEur: -42.1, asOfDate: "2023-08-31" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );
    await applyBankImportFleetCashSnapshot({
      accountId: "acct-1",
      balanceEur: -42.1,
      asOfDate: "2023-08-31",
      statementIban: VR_CARD,
    });
    await applyBankImportFleetCashSnapshot({
      accountId: "acct-1",
      balanceEur: -42.1,
      asOfDate: "2023-08-31",
    });
    vi.unstubAllGlobals();
    expect(bodies[0]).toMatchObject({ statementIban: VR_CARD });
    expect(bodies[1]).not.toHaveProperty("statementIban");
  });
});
