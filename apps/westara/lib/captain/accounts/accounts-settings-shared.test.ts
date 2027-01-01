import { describe, expect, it } from "vitest";
import { accountRowKindLabel } from "@/lib/captain/accounts/account-row-kind-label-shared";
import {
  ACCOUNT_TYPE_ACCENT,
  accountConnectionBadge,
  accountConnectionStatusFromLiveLinks,
  accountConnectionUsesBtcWatchCopy,
  accountFormTypeHintKind,
  accountIdentityEmptyHintKind,
  accountListDisplayValue,
  accountListEventsCount,
  accountListIsPortemonnaie,
  accountOffersFullIbanRemoval,
  accountTypeAccentColor,
  accountTypeBadge,
  accountTypeChangeAllowed,
  accountTypeChangeLock,
  accountTypeListMessageKey,
  accountTypeMarkKind,
  accountTypeValuesForSelect,
  DEFAULT_ACCOUNT_COLOR,
  formatAisLinkedRemoteAria,
  fullIbanRemovalPatch,
  isCardAccount,
  isCashOnHandAccount,
  isInternalAccountExternalRef,
  mapAccountType,
  normalizeAccountColor,
  slugifyAccountName,
  statementBookMarkAllowed,
} from "@/lib/captain/accounts/accounts-settings-shared";
import { CAPTAIN_BTC_ORANGE } from "@/lib/captain/core/chart-colors-shared";

describe("accountListEventsCount", () => {
  it("uses Actuals for cash and other, logbook for depot and BTC", () => {
    expect(
      accountListEventsCount({
        accountType: "bank_cash",
        transactionCount: 1,
        actualsCount: 42,
      }),
    ).toBe(42);
    expect(
      accountListEventsCount({
        accountType: "bank_cash",
        transactionCount: 1,
      }),
    ).toBe(0);
    expect(
      accountListEventsCount({
        accountType: "other",
        transactionCount: 0,
        actualsCount: 1,
      }),
    ).toBe(1);
    expect(
      accountListEventsCount({
        accountType: "bank_portfolio",
        transactionCount: 8,
        actualsCount: 99,
      }),
    ).toBe(8);
    expect(
      accountListEventsCount({
        accountType: "btc_wallet",
        transactionCount: 3,
        actualsCount: 10,
      }),
    ).toBe(3);
  });
});

describe("accountListDisplayValue", () => {
  it("shows signed actuals net on manual cash, and Restschuld on a loan", () => {
    expect(
      accountListDisplayValue({
        accountType: "bank_cash",
        holdingsValue: 0,
        positionCount: 0,
        actualsNet: 600,
        actualsCount: 1,
        connectionStatus: "manual",
      }),
    ).toBe(600);
    expect(
      accountListDisplayValue({
        accountType: "other",
        holdingsValue: 0,
        positionCount: 0,
        actualsNet: 600,
        actualsCount: 1,
        connectionStatus: "manual",
      }),
    ).toBe(0);
    expect(
      accountListDisplayValue({
        accountType: "loan",
        holdingsValue: 0,
        positionCount: 0,
        actualsNet: 600,
        actualsCount: 1,
        connectionStatus: "manual",
        remainingPrincipal: 100_000,
      }),
    ).toBe(-100_000);
    expect(
      accountListDisplayValue({
        accountType: "loan",
        holdingsValue: 0,
        positionCount: 0,
        actualsNet: -12_000,
        actualsCount: 4,
        connectionStatus: "connected",
        hasBankLink: true,
        remoteKind: "loan",
        statementClosingBalance: 12_000,
        remainingPrincipal: 1,
      }),
    ).toBe(-12_000);
  });

  it("keeps Fleet holdings when a snapshot or position exists", () => {
    expect(
      accountListDisplayValue({
        accountType: "bank_cash",
        holdingsValue: 100,
        positionCount: 1,
        actualsNet: 600,
        actualsCount: 3,
        connectionStatus: "manual",
      }),
    ).toBe(100);
    expect(
      accountListDisplayValue({
        accountType: "bank_cash",
        holdingsValue: 0,
        positionCount: 1,
        actualsNet: 600,
        actualsCount: 3,
        connectionStatus: "manual",
      }),
    ).toBe(0);
  });

  it("does not invent a balance for connected cash without a snapshot", () => {
    expect(
      accountListDisplayValue({
        accountType: "bank_cash",
        holdingsValue: 0,
        positionCount: 0,
        actualsNet: -222.57,
        actualsCount: 6,
        connectionStatus: "connected",
        hasBankLink: true,
      }),
    ).toBe(0);
  });

  it("does not invent a balance for connected other without a snapshot", () => {
    expect(
      accountListDisplayValue({
        accountType: "other",
        holdingsValue: 0,
        positionCount: 0,
        actualsNet: -222.57,
        actualsCount: 6,
        connectionStatus: "connected",
        hasBankLink: true,
      }),
    ).toBe(0);
  });

  it("does not use Istwerte or holdings as illiquid list Wert", () => {
    expect(
      accountListDisplayValue({
        accountType: "home",
        holdingsValue: 0,
        positionCount: 0,
        actualsNet: 12_000,
        actualsCount: 4,
        yourValue: 450_000,
      }),
    ).toBe(450_000);
    expect(
      accountListDisplayValue({
        accountType: "property",
        holdingsValue: 99,
        positionCount: 1,
        actualsNet: 12_000,
        actualsCount: 4,
        yourValue: null,
      }),
    ).toBe(0);
  });
});

describe("account form type hints", () => {
  it("never mixes bank and depot in one empty-hint kind", () => {
    expect(accountIdentityEmptyHintKind("bank_cash")).toBe("cash");
    expect(accountIdentityEmptyHintKind("bank_portfolio")).toBe("depot");
    expect(accountIdentityEmptyHintKind("btc_exchange")).toBe("exchange");
    expect(accountIdentityEmptyHintKind("other")).toBeNull();
    expect(accountIdentityEmptyHintKind("btc_wallet")).toBeNull();
  });

  it("explains every type under the type select, including Other", () => {
    expect(accountFormTypeHintKind("bank_cash")).toBe("cash");
    expect(accountFormTypeHintKind("bank_portfolio")).toBe("depot");
    expect(accountFormTypeHintKind("btc_wallet")).toBe("wallet");
    expect(accountFormTypeHintKind("btc_exchange")).toBe("exchange");
    expect(accountFormTypeHintKind("loan")).toBe("loan");
    expect(accountFormTypeHintKind("membership")).toBe("membership");
    expect(accountFormTypeHintKind("other")).toBe("other");
    expect(accountFormTypeHintKind("home")).toBe("illiquid");
    expect(accountFormTypeHintKind("valuable")).toBe("illiquid");
  });
});

describe("accountTypeChangeAllowed", () => {
  it("locks cash with Istwerte so it cannot become Other or Depot", () => {
    expect(
      accountTypeChangeAllowed({
        from: "bank_cash",
        to: "other",
        actualsCount: 1,
      }),
    ).toEqual({ ok: false, reason: "has_actuals" });
    expect(
      accountTypeChangeAllowed({
        from: "bank_cash",
        to: "bank_portfolio",
        actualsCount: 1,
      }),
    ).toEqual({ ok: false, reason: "has_actuals" });
    expect(
      accountTypeChangeLock({
        from: "bank_cash",
        actualsCount: 1,
      }),
    ).toBe("has_actuals");
  });

  it("lets a loan shell become cash, and locks connected cash", () => {
    expect(
      accountTypeChangeAllowed({
        from: "other",
        to: "bank_cash",
        actualsCount: 4,
      }),
    ).toEqual({ ok: true });
    expect(
      accountTypeChangeAllowed({
        from: "other",
        to: "bank_cash",
        positionCount: 1,
      }),
    ).toEqual({ ok: true });
    expect(
      accountTypeChangeAllowed({
        from: "bank_cash",
        to: "other",
        actualsCount: 0,
        connectionStatus: "connected",
        hasBankLink: true,
      }),
    ).toEqual({ ok: false, reason: "connected" });
    expect(
      accountTypeChangeLock({
        from: "bank_cash",
        actualsCount: 0,
        hasBankLink: true,
      }),
    ).toBe("connected");
  });

  it("locks a connected depot and a depot that already has Activity", () => {
    expect(
      accountTypeChangeAllowed({
        from: "bank_portfolio",
        to: "bank_cash",
        connectionStatus: "connected",
        hasBankLink: true,
      }),
    ).toEqual({ ok: false, reason: "connected" });
    expect(
      accountTypeChangeLock({
        from: "bank_portfolio",
        connectionStatus: "connected",
        hasBankLink: true,
      }),
    ).toBe("connected");
    expect(
      accountTypeChangeAllowed({
        from: "bank_portfolio",
        to: "bank_cash",
        transactionCount: 12,
      }),
    ).toEqual({ ok: false, reason: "has_activity" });
    expect(
      accountTypeChangeAllowed({
        from: "bank_portfolio",
        to: "btc_wallet",
        positionCount: 1,
      }),
    ).toEqual({ ok: false, reason: "has_activity" });
  });

  it("locks cash with a Fleet snapshot so it cannot become depot", () => {
    expect(
      accountTypeChangeAllowed({
        from: "bank_cash",
        to: "bank_portfolio",
        positionCount: 1,
      }),
    ).toEqual({ ok: false, reason: "has_activity" });
  });

  it("locks other with Istwerte so it cannot become depot or BTC", () => {
    expect(
      accountTypeChangeAllowed({
        from: "other",
        to: "bank_portfolio",
        actualsCount: 2,
      }),
    ).toEqual({ ok: false, reason: "has_actuals" });
    expect(
      accountTypeChangeAllowed({
        from: "other",
        to: "btc_wallet",
        actualsCount: 2,
      }),
    ).toEqual({ ok: false, reason: "has_actuals" });
  });

  it("locks watch-only BTC and a disconnected AIS row that still has a bank link", () => {
    expect(
      accountTypeChangeAllowed({
        from: "btc_wallet",
        to: "bank_cash",
        hasWatchOnly: true,
      }),
    ).toEqual({ ok: false, reason: "connected" });
    expect(
      accountTypeChangeAllowed({
        from: "bank_cash",
        to: "bank_portfolio",
        connectionStatus: "disconnected",
        hasBankLink: true,
      }),
    ).toEqual({ ok: false, reason: "connected" });
    expect(
      accountTypeChangeAllowed({
        from: "bank_portfolio",
        to: "bank_cash",
        connectionStatus: "manual",
        hasEtoroConnect: true,
      }),
    ).toEqual({ ok: false, reason: "connected" });
    expect(
      accountTypeChangeAllowed({
        from: "bank_portfolio",
        to: "bank_cash",
        connectionStatus: "manual",
        liveBookSources: {
          ais: false,
          etoro: true,
          wealthapi: false,
          ibkr: false,
        },
      }),
    ).toEqual({ ok: false, reason: "connected" });
  });

  it("lets empty illiquid change type, and locks valued illiquid to the four", () => {
    expect(
      accountTypeChangeAllowed({
        from: "home",
        to: "bank_cash",
      }),
    ).toEqual({ ok: true });
    expect(
      accountTypeChangeAllowed({
        from: "home",
        to: "property",
        yourValueSet: true,
      }),
    ).toEqual({ ok: true });
    expect(
      accountTypeChangeAllowed({
        from: "home",
        to: "bank_cash",
        yourValueSet: true,
      }),
    ).toEqual({ ok: false, reason: "illiquid_valued" });
    expect(
      accountTypeChangeAllowed({
        from: "vehicle",
        to: "other",
        hasLinkedLoan: true,
      }),
    ).toEqual({ ok: false, reason: "illiquid_valued" });
  });
});

describe("statementBookMarkAllowed", () => {
  it("lets an empty depot turn the mark on and off", () => {
    expect(statementBookMarkAllowed({ next: true, current: false })).toEqual({
      ok: true,
    });
    expect(statementBookMarkAllowed({ next: false, current: true })).toEqual({
      ok: true,
    });
    expect(statementBookMarkAllowed({ next: true, current: true })).toEqual({
      ok: true,
    });
  });

  it("blocks the mark when the depot already has bookings", () => {
    expect(
      statementBookMarkAllowed({
        next: true,
        current: false,
        transactionCount: 2,
      }),
    ).toEqual({ ok: false, reason: "has_activity" });
    expect(
      statementBookMarkAllowed({
        next: true,
        current: false,
        positionCount: 1,
      }),
    ).toEqual({ ok: false, reason: "has_activity" });
    expect(
      statementBookMarkAllowed({
        next: false,
        current: true,
        statementSleeveCount: 1,
      }),
    ).toEqual({ ok: false, reason: "has_activity" });
  });

  it("blocks turning the mark on for a connected depot, and allows turning it off when nothing is booked", () => {
    expect(
      statementBookMarkAllowed({
        next: true,
        current: false,
        hasEtoroConnect: true,
      }),
    ).toEqual({ ok: false, reason: "connected" });
    expect(
      statementBookMarkAllowed({
        next: false,
        current: true,
        hasEtoroConnect: true,
      }),
    ).toEqual({ ok: true });
  });
});

describe("accountTypeValuesForSelect", () => {
  it("lists every creatable type, and hides leftover other", () => {
    expect(accountTypeValuesForSelect(null)).toEqual([
      "bank_cash",
      "bank_portfolio",
      "btc_wallet",
      "btc_exchange",
      "loan",
      "membership",
    ]);
  });

  it("lists only the current type when a live link owns it", () => {
    expect(
      accountTypeValuesForSelect({
        from: "bank_cash",
        connectionStatus: "connected",
        hasBankLink: true,
      }),
    ).toEqual(["bank_cash"]);
  });

  it("lets a loan shell still become cash", () => {
    expect(
      accountTypeValuesForSelect({
        from: "loan",
        actualsCount: 4,
      }),
    ).toEqual(["bank_cash", "loan"]);
    expect(
      accountTypeValuesForSelect({
        from: "other",
        actualsCount: 4,
      }),
    ).toEqual(["bank_cash", "other"]);
  });

  it("hides illiquid types on registry create", () => {
    expect(accountTypeValuesForSelect(null)).toEqual([
      "bank_cash",
      "bank_portfolio",
      "btc_wallet",
      "btc_exchange",
      "loan",
      "membership",
    ]);
    expect(accountTypeValuesForSelect(null)).not.toContain("home");
  });

  it("lists only Real estate / Vehicle / Valuable on Sachwerte create", () => {
    expect(accountTypeValuesForSelect(null, { illiquidOnly: true })).toEqual([
      "home",
      "vehicle",
      "valuable",
    ]);
    expect(
      accountTypeValuesForSelect(
        { from: "home", yourValueSet: true },
        { illiquidOnly: true },
      ),
    ).toEqual(["home", "vehicle", "valuable"]);
  });

  it("does not mix illiquid types onto a loan even if illiquidOnly is set", () => {
    const values = accountTypeValuesForSelect(
      { from: "other" },
      { illiquidOnly: true },
    );
    expect(values).toContain("other");
    expect(values).not.toContain("home");
    expect(values).not.toContain("vehicle");
    expect(values).not.toContain("valuable");
  });
});

describe("accountConnectionStatusFromLiveLinks", () => {
  it("keeps connected when a book link or BTC watch remains", () => {
    expect(
      accountConnectionStatusFromLiveLinks({
        book: { ais: true, etoro: false, wealthapi: false, ibkr: false },
      }),
    ).toBe("connected");
    expect(
      accountConnectionStatusFromLiveLinks({
        book: { ais: false, etoro: true, wealthapi: false, ibkr: false },
      }),
    ).toBe("connected");
    expect(
      accountConnectionStatusFromLiveLinks({
        book: { ais: false, etoro: false, wealthapi: false, ibkr: true },
      }),
    ).toBe("connected");
    expect(
      accountConnectionStatusFromLiveLinks({
        book: { ais: false, etoro: false, wealthapi: false, ibkr: false },
        watchOnly: true,
      }),
    ).toBe("connected");
    expect(
      accountConnectionStatusFromLiveLinks({
        book: { ais: false, etoro: false, wealthapi: false, ibkr: false },
      }),
    ).toBe("manual");
  });

  it("keeps connected when eToro remains next to an unhealthy AIS remote", () => {
    expect(
      accountConnectionStatusFromLiveLinks({
        book: { ais: true, etoro: true, wealthapi: false, ibkr: false },
        aisStatus: "error",
      }),
    ).toBe("connected");
  });

  it("surfaces AIS-only error/expired", () => {
    expect(
      accountConnectionStatusFromLiveLinks({
        book: { ais: true, etoro: false, wealthapi: false, ibkr: false },
        aisStatus: "error",
      }),
    ).toBe("error");
    expect(
      accountConnectionStatusFromLiveLinks({
        book: { ais: true, etoro: false, wealthapi: false, ibkr: false },
        aisStatus: "expired",
      }),
    ).toBe("error");
  });

  it("keeps connected when AIS is linked even if Holen left lastError", () => {
    expect(
      accountConnectionStatusFromLiveLinks({
        book: { ais: true, etoro: false, wealthapi: false, ibkr: false },
        aisStatus: "linked",
      }),
    ).toBe("connected");
  });
});

describe("normalizeAccountColor", () => {
  it("returns default for empty values", () => {
    expect(normalizeAccountColor(null)).toBe(DEFAULT_ACCOUNT_COLOR);
    expect(normalizeAccountColor(undefined)).toBe(DEFAULT_ACCOUNT_COLOR);
    expect(normalizeAccountColor("")).toBe(DEFAULT_ACCOUNT_COLOR);
  });

  it("lowercases hex with hash", () => {
    expect(normalizeAccountColor("#FF00AA")).toBe("#ff00aa");
  });

  it("adds hash for six-digit hex", () => {
    expect(normalizeAccountColor("6366F1")).toBe("#6366f1");
  });

  it("falls back for invalid strings", () => {
    expect(normalizeAccountColor("red")).toBe(DEFAULT_ACCOUNT_COLOR);
    expect(normalizeAccountColor("#abc")).toBe(DEFAULT_ACCOUNT_COLOR);
  });
});

describe("accountTypeAccentColor", () => {
  it("returns product type accents", () => {
    expect(accountTypeAccentColor("bank_cash")).toBe(
      ACCOUNT_TYPE_ACCENT.bank_cash,
    );
    expect(accountTypeAccentColor("bank_portfolio")).toBe(
      ACCOUNT_TYPE_ACCENT.bank_portfolio,
    );
    expect(accountTypeAccentColor("btc_wallet")).toBe(
      ACCOUNT_TYPE_ACCENT.btc_wallet,
    );
    expect(accountTypeAccentColor("btc_exchange")).toBe(
      ACCOUNT_TYPE_ACCENT.btc_exchange,
    );
    expect(accountTypeAccentColor("other")).toBe(ACCOUNT_TYPE_ACCENT.other);
    expect(ACCOUNT_TYPE_ACCENT.btc_wallet).toBe(CAPTAIN_BTC_ORANGE);
    expect(ACCOUNT_TYPE_ACCENT.btc_exchange).toBe(CAPTAIN_BTC_ORANGE);
    expect(ACCOUNT_TYPE_ACCENT.btc_wallet).toBe("#f7931a");
    expect(ACCOUNT_TYPE_ACCENT.btc_exchange).toBe("#f7931a");
  });

  it("falls back for unknown types", () => {
    expect(accountTypeAccentColor(null)).toBe(ACCOUNT_TYPE_ACCENT.other);
    expect(accountTypeAccentColor("unknown")).toBe(ACCOUNT_TYPE_ACCENT.other);
  });
});

describe("accountTypeBadge BTC pills", () => {
  it("uses the shared BTC asset-class token for wallet and exchange", () => {
    const wallet = accountTypeBadge("btc_wallet").className;
    const exchange = accountTypeBadge("btc_exchange").className;
    expect(wallet).toBe(exchange);
    expect(wallet).toContain("var(--captain-btc)");
    expect(wallet).toContain("var(--captain-btc-text)");
    expect(wallet).not.toMatch(/amber-|orange-/);
  });
});

describe("accountTypeMarkKind / list keys", () => {
  it("maps cash, depot, chain, and fallback marks", () => {
    expect(accountTypeMarkKind("bank_cash")).toBe("cash");
    expect(accountTypeMarkKind("bank_cash", { cashOnHand: true })).toBe(
      "cashOnHand",
    );
    expect(accountTypeMarkKind("bank_cash", { card: true })).toBe("card");
    expect(
      accountTypeMarkKind("bank_cash", { card: true, cashOnHand: true }),
    ).toBe("card");
    expect(accountTypeMarkKind("bank_portfolio", { card: true })).toBe(
      "portfolio",
    );
    expect(accountTypeMarkKind("bank_portfolio", { cashOnHand: true })).toBe(
      "portfolio",
    );
    expect(accountTypeMarkKind("bank_portfolio")).toBe("portfolio");
    expect(accountTypeMarkKind("bank_portfolio", { statementBook: true })).toBe(
      "statement",
    );
    expect(accountTypeMarkKind("btc_wallet")).toBe("btc");
    expect(accountTypeMarkKind("btc_exchange")).toBe("btc");
    expect(accountTypeMarkKind("loan")).toBe("loan");
    expect(accountTypeMarkKind("receivable")).toBe("loan");
    expect(accountTypeMarkKind("membership")).toBe("membership");
    expect(accountTypeMarkKind("other")).toBe("other");
    expect(accountTypeMarkKind("land")).toBe("land");
    expect(accountTypeMarkKind("home")).toBe("illiquid");
    expect(accountTypeMarkKind("property")).toBe("illiquid");
    expect(accountTypeMarkKind("vehicle")).toBe("vehicle");
    expect(accountTypeMarkKind("valuable")).toBe("valuable");
    expect(accountTypeMarkKind("misc")).toBe("misc");
    expect(accountTypeMarkKind(null)).toBe("other");
  });

  it("names a designated Portemonnaie in the Konten list", () => {
    expect(
      accountListIsPortemonnaie({
        accountType: "bank_cash",
        isPortemonnaie: true,
      }),
    ).toBe(true);
    expect(
      accountListIsPortemonnaie({
        accountType: "bank_cash",
        isPortemonnaie: false,
      }),
    ).toBe(false);
    expect(
      accountListIsPortemonnaie({
        accountType: "bank_portfolio",
        isPortemonnaie: true,
      }),
    ).toBe(false);
    expect(
      accountRowKindLabel({
        accountType: "bank_cash",
        isPortemonnaie: true,
        aisRemoteKind: "savings",
      }),
    ).toBe("portemonnaie");
    expect(
      accountRowKindLabel({
        accountType: "bank_cash",
        aisRemoteKind: "savings",
      }),
    ).toBe("savings");
    expect(
      accountRowKindLabel({
        accountType: "bank_cash",
        aisRemoteKind: "bausparen",
      }),
    ).toBe("bausparen");
    expect(
      accountRowKindLabel({
        accountType: "bank_cash",
        aisRemoteKind: "cash",
      }),
    ).toBeNull();
    expect(
      accountRowKindLabel({
        accountType: "credit_card",
        aisRemoteKind: "card",
      }),
    ).toBeNull();
  });

  it("keeps named banks and brokers off the cash-on-hand mark", () => {
    expect(isCashOnHandAccount({})).toBe(true);
    expect(isCashOnHandAccount({ institutionName: "  " })).toBe(true);
    expect(isCashOnHandAccount({ institutionName: "eToro" })).toBe(false);
    expect(isCashOnHandAccount({ ibanLast4: "3000" })).toBe(false);
    expect(isCashOnHandAccount({ hasBankLink: true })).toBe(false);
    expect(isCashOnHandAccount({ name: "Sparkasse Girokonto" })).toBe(false);
    expect(isCashOnHandAccount({ name: "DKB" })).toBe(false);
    expect(isCashOnHandAccount({ name: "Bargeld" })).toBe(true);
    expect(isCardAccount({ aisRemoteKind: "card" })).toBe(true);
    expect(isCardAccount({ aisRemoteKind: " Card " })).toBe(true);
    expect(isCardAccount({ aisRemoteKind: "cash" })).toBe(false);
  });

  it("uses short list copy keys", () => {
    expect(accountTypeListMessageKey("bank_cash")).toBe("typesList.bankCash");
    expect(accountTypeListMessageKey("bank_portfolio")).toBe(
      "typesList.bankPortfolio",
    );
    expect(accountTypeListMessageKey("unknown")).toBeUndefined();
  });
});

describe("mapAccountType", () => {
  it("maps canonical labels and legacy slugs", () => {
    expect(mapAccountType("Bank Cash")).toBe("bank_cash");
    expect(mapAccountType("Bank Portfolio")).toBe("bank_portfolio");
    expect(mapAccountType("BTC Wallet")).toBe("btc_wallet");
    expect(mapAccountType("BTC Exchange")).toBe("btc_exchange");
    expect(mapAccountType("broker")).toBe("bank_portfolio");
    expect(mapAccountType("crypto_exchange")).toBe("btc_exchange");
  });

  it("infers BTC exchange from account names", () => {
    expect(mapAccountType(undefined, "Kraken")).toBe("btc_exchange");
  });
});

describe("slugifyAccountName", () => {
  it("lowercases and hyphenates names", () => {
    expect(slugifyAccountName("Trade Republic")).toBe("trade-republic");
  });

  it("strips punctuation", () => {
    expect(slugifyAccountName("Kraken (EUR)")).toBe("kraken-eur");
  });

  it("keeps European letters as folded ASCII slugs", () => {
    expect(slugifyAccountName("Giro Łódź")).toBe("giro-lodz");
    expect(slugifyAccountName("Café")).toBe("cafe");
  });

  it("returns empty for symbols-only input", () => {
    expect(slugifyAccountName("!!!")).toBe("");
  });
});

describe("accountConnectionBadge", () => {
  it("hides manual (default) accounts", () => {
    expect(accountConnectionBadge("manual")).toBeNull();
    expect(accountConnectionBadge(null)).toBeNull();
  });

  it("surfaces connected with ok (green) tone; error/disconnected stay signal tones", () => {
    expect(accountConnectionBadge("connected")).toEqual({
      kind: "connected",
      tone: "ok",
    });
    expect(accountConnectionBadge("error")).toEqual({
      kind: "error",
      tone: "warn",
    });
    expect(accountConnectionBadge("disconnected")).toEqual({
      kind: "disconnected",
      tone: "idle",
    });
  });
});

describe("formatAisLinkedRemoteAria", () => {
  const countLabel = (count: number) =>
    count === 1 ? "1 bank account linked" : `${count} bank accounts linked`;

  it("keeps the single-link whisper", () => {
    expect(
      formatAisLinkedRemoteAria({
        remoteCount: 1,
        labels: ["Kontokorrent"],
        fallback: "Linked via Open Banking",
        countLabel,
      }),
    ).toBe("Linked via Open Banking");
  });

  it("names two remotes on one Westara row", () => {
    expect(
      formatAisLinkedRemoteAria({
        remoteCount: 2,
        labels: ["Kontokorrent", "Kreditkartenkonto"],
        fallback: "Linked via Open Banking",
        countLabel,
      }),
    ).toBe("2 bank accounts linked · Kontokorrent · Kreditkartenkonto");
  });
});

describe("accountConnectionUsesBtcWatchCopy", () => {
  it("uses chain/watch copy for BTC types only", () => {
    expect(accountConnectionUsesBtcWatchCopy("btc_wallet")).toBe(true);
    expect(accountConnectionUsesBtcWatchCopy("btc_exchange")).toBe(true);
    expect(accountConnectionUsesBtcWatchCopy("bank_cash")).toBe(false);
    expect(accountConnectionUsesBtcWatchCopy("bank_portfolio")).toBe(false);
    expect(accountConnectionUsesBtcWatchCopy(null)).toBe(false);
  });
});

describe("Remove IBAN (manual accounts only)", () => {
  it("manual account: clears only iban and leaves ibanLast4 untouched", () => {
    const result = fullIbanRemovalPatch({ connectionStatus: "manual" });
    expect(result).toEqual({ ok: true, updates: { iban: null } });
    if (result.ok) expect("ibanLast4" in result.updates).toBe(false);
  });

  it("is idempotent: the same write whether or not a full IBAN is stored", () => {
    const first = fullIbanRemovalPatch({ connectionStatus: "manual" });
    const again = fullIbanRemovalPatch({ connectionStatus: "manual" });
    expect(again).toEqual(first);
  });

  it.each([
    ["AIS bank link", { connectionStatus: "manual", hasBankLink: true }],
    ["connected status", { connectionStatus: "connected" }],
    ["AIS error status", { connectionStatus: "error" }],
    ["BTC watch", { connectionStatus: "manual", hasWatchOnly: true }],
    [
      "live source map",
      {
        connectionStatus: "manual",
        liveBookSources: {
          ais: false,
          etoro: true,
          wealthapi: false,
          ibkr: false,
        },
      },
    ],
  ])("refuses a linked account (%s)", (_label, input) => {
    expect(fullIbanRemovalPatch(input)).toEqual({ ok: false });
  });

  it("offers the action only for a manual account with a stored full IBAN", () => {
    expect(
      accountOffersFullIbanRemoval({
        connectionStatus: "manual",
        hasStoredFullIban: true,
      }),
    ).toBe(true);
    expect(
      accountOffersFullIbanRemoval({
        connectionStatus: "manual",
        hasStoredFullIban: false,
      }),
    ).toBe(false);
    expect(accountOffersFullIbanRemoval({ connectionStatus: "manual" })).toBe(
      false,
    );
    expect(
      accountOffersFullIbanRemoval({
        connectionStatus: "connected",
        hasBankLink: true,
        hasStoredFullIban: true,
      }),
    ).toBe(false);
  });
});

describe("isInternalAccountExternalRef", () => {
  it("hides Day-0 atomic first-balance idempotency markers while keeping user refs", () => {
    expect(isInternalAccountExternalRef("first-balance:abc12345")).toBe(true);
    expect(isInternalAccountExternalRef("  first-balance:abc12345  ")).toBe(
      true,
    );
    expect(isInternalAccountExternalRef("DEPOT-42")).toBe(false);
    expect(isInternalAccountExternalRef(null)).toBe(false);
    expect(isInternalAccountExternalRef(undefined)).toBe(false);
  });
});
