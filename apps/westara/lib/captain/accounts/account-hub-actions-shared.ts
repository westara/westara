import { accountSettingsLooksEmpty } from "@/lib/captain/accounts/accounts-linked-inventory-shared";
import { btcWalletChainOrBitcoin } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import {
  isIlliquidAccountType,
  remainingPrincipalWriteAllowed,
} from "@/lib/captain/accounts/illiquid-shared";
import {
  accountLiveBookBlocksManualLedger,
  accountTypeFeedsActuals,
  isBtcAccountType,
  isBtcWalletAccountType,
  isCashAccountType,
  isLedgerLogbookAccountType,
  primaryLogbookActionForAccount,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import { parseGermanMoneyInput } from "@/lib/captain/core/number-input-shared";

/** Secondary account-hub actions (after the type-aware primary log CTA). */
export type AccountHubNavActionId =
  | "add_booking"
  | "enter_statement"
  | "record_withdrawal"
  | "view_fleet_positions"
  | "view_cash_in_fleet"
  | "view_btc_holdings"
  | "view_xbt_holdings"
  | "view_actuals"
  | "view_logbook";

/** Household booked lines — not the portfolio logbook. */
export const ACCOUNT_HUB_ACTUALS_HREF = "/budget/spend?month=all";

/** Istwerte for this cash/`other` account (`month=all`). */
export function accountHubActualsHref(accountId: string): string {
  const id = accountId.trim();
  if (!id) return ACCOUNT_HUB_ACTUALS_HREF;
  return `${ACCOUNT_HUB_ACTUALS_HREF}&accountId=${encodeURIComponent(id)}`;
}

/** Open the Actuals mini-sheet for this cash/`other` host. */
export function accountHubActualsCreateHref(accountId: string): string {
  return `${accountHubActualsHref(accountId)}&create=1`;
}

/** Open Endwert zum Datum on Holdings with this depot already chosen. */
export function accountHubStatementHref(accountId: string): string {
  const id = accountId.trim();
  return `/fleet?accountId=${encodeURIComponent(id)}&statement=1`;
}

function isEndValueDepot(account: {
  accountType: string;
  statementBook?: boolean | null;
}): boolean {
  return (
    account.accountType === "bank_portfolio" && account.statementBook === true
  );
}

/**
 * Palette / hub “open the ledger” href. Broker cash (eToro / WealthAPI /
 * IBKR) stays on Verlauf — mixed Ist+Logbook tape is forbidden.
 */
export function accountHubLedgerViewHref(
  account: AccountHubNavActionInput,
): string {
  if (
    accountTypeFeedsActuals(account.accountType) &&
    !accountHubIsBrokerCash(account)
  ) {
    return accountHubActualsHref(account.id);
  }
  return `/log?accountId=${account.id}`;
}

export type AccountManualBookingKind = "actuals" | "logbook" | "statement";

export type AccountManualBookingAction = {
  kind: AccountManualBookingKind;
  href: string;
};

function accountHubIsBrokerCash(account: {
  accountType: string;
  hasEtoroConnect?: boolean;
  hasWealthapiConnect?: boolean;
  hasIbkrConnect?: boolean;
}): boolean {
  return (
    isCashAccountType(account.accountType) &&
    (Boolean(account.hasEtoroConnect) ||
      Boolean(account.hasWealthapiConnect) ||
      Boolean(account.hasIbkrConnect))
  );
}

/**
 * Manual create for this account — Istwerte for cash/loan (incl. AIS
 * household corrections), Verlauf for manual depot/BTC/membership. Null when the live
 * book is SoT (broker cash, watch-only BTC, connected depot) or illiquid.
 */
export function accountManualBookingAction(
  account: AccountHubNavActionInput,
): AccountManualBookingAction | null {
  if (isIlliquidAccountType(account.accountType)) return null;
  if (isEndValueDepot(account)) {
    return { kind: "statement", href: accountHubStatementHref(account.id) };
  }
  if (accountHubIsBrokerCash(account)) return null;
  if (accountTypeFeedsActuals(account.accountType)) {
    return {
      kind: "actuals",
      href: accountHubActualsCreateHref(account.id),
    };
  }
  if (
    btcWatchBlocksManualLedger(
      account.accountType,
      account.hasBtcWatchConnection,
    )
  ) {
    return null;
  }
  if (account.hasIbkrConnect) return null;
  const logbook = primaryLogbookActionForAccount(account);
  if (!logbook) return null;
  return { kind: "logbook", href: logbook.href };
}

/**
 * Keep logbook “Set opening balance” only for empty manual cash.
 * Buchung replaces generic Add transaction / Record deposit / BTC trade.
 */
export function accountHubShowsOpeningBalanceRow(
  account: AccountHubNavActionInput,
): boolean {
  if (accountHubFundingActionVariant(account) === "hidden") return false;
  const booking = accountManualBookingAction(account);
  if (booking?.kind === "logbook" || booking?.kind === "statement")
    return false;
  if (booking?.kind === "actuals") {
    return (
      primaryLogbookActionForAccount(account)?.transactionType ===
      "opening_balance"
    );
  }
  return true;
}

export type AccountHubNavAction = {
  id: AccountHubNavActionId;
  href: string;
};

export type AccountHubNavActionInput = {
  id: string;
  accountType: string;
  positionCount?: number;
  /**
   * Watch-only (zpub) on btc_wallet:
   * - `true` connected · `false` not · `null` status still loading
   * - omit/`undefined` = treat as not connected (pure helpers / tests)
   */
  hasBtcWatchConnection?: boolean | null;
  /** accounts.connectionStatus — may stay `manual` after AIS map. */
  connectionStatus?: string | null;
  /** Live AIS row mapped to this cash account (Bank block = Connected). */
  hasBankLink?: boolean;
  /** Live eToro Read-key on this depot. */
  hasEtoroConnect?: boolean;
  /** Live WealthAPI broker-rail on this depot. */
  hasWealthapiConnect?: boolean;
  /** Live IBKR Flex connect on this depot. */
  hasIbkrConnect?: boolean;
  /** `btc_wallet` chain (`bitcoin` | `xbt`). Blank is SHA-256. */
  network?: string | null;
  /** End-value depot. Buchung opens the Holdings sheet, not Activity. */
  statementBook?: boolean | null;
  /** For cash → Fleet jump: only when composition has 2+ asset classes. */
  cashValue?: number;
  btcValue?: number;
  xbtValue?: number;
  equitiesValue?: number;
};

/**
 * Hide manual deposit/opening/withdrawal while watch status is unknown or live.
 * `undefined` stays non-blocking so pure call sites without a fetch still work.
 */
export function btcWatchBlocksManualLedger(
  accountType: string,
  hasBtcWatchConnection?: boolean | null,
): boolean {
  if (!isBtcWalletAccountType(accountType)) return false;
  if (hasBtcWatchConnection === false) return false;
  if (hasBtcWatchConnection === true) return true;
  // null = loading — hide to avoid flash of double-book CTAs
  return hasBtcWatchConnection === null;
}

/**
 * Whether the type-aware funding CTA belongs in Konto hub Aktionen.
 * Aktionen rows are always outline (`secondary` paint). Gold stays on
 * Edit in the footer, and on Connect / Renew in the bank/watch block.
 * - primary | secondary: show the row (legacy names; paint is outline)
 * - hidden: do not render (empty btc_wallet with active watch-only)
 */
export type AccountHubFundingActionVariant = "primary" | "secondary" | "hidden";

/**
 * Live AIS is balance SoT for Istwerte hosts (cash and loan).
 * Never offer a logbook opening and never invent Wert from 90-day bookings.
 */
export function accountHubAisOwnsCash(input: {
  accountType: string;
  connectionStatus?: string | null;
  hasBankLink?: boolean;
}): boolean {
  if (!accountTypeFeedsActuals(input.accountType)) return false;
  if (input.hasBankLink) return true;
  return (
    input.connectionStatus === "connected" || input.connectionStatus === "error"
  );
}

const MANUAL_LOAN_AS_OF_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Hub may type Restschuld only on a manual loan.
 * A bank loan keeps the statement closing. Cash Saldo and position Einstand
 * are different numbers and stay off this row.
 */
export function accountHubEditsManualLoanPrincipal(input: {
  accountType: string;
  connectionStatus?: string | null;
  hasBankLink?: boolean;
  aisRemoteKind?: string | null;
}): boolean {
  if (!remainingPrincipalWriteAllowed({ accountType: input.accountType })) {
    return false;
  }
  if (
    accountHubAisOwnsCash({
      accountType: input.accountType,
      connectionStatus: input.connectionStatus,
      hasBankLink: input.hasBankLink,
    })
  ) {
    return false;
  }
  const kind = input.aisRemoteKind?.trim().toLowerCase() ?? "";
  return kind !== "loan";
}

export type ManualLoanPrincipalPatch =
  | {
      ok: true;
      remainingPrincipal: number | null;
      remainingPrincipalAsOf: string | null;
    }
  | { ok: false; reason: "invalid" };

/**
 * Blank amount clears Restschuld and Stichtag.
 * A set amount with a blank date uses `today`.
 */
export function manualLoanPrincipalPatch(input: {
  amountText: string;
  asOf: string;
  today: string;
}): ManualLoanPrincipalPatch {
  const raw = input.amountText.trim();
  if (!raw) {
    return { ok: true, remainingPrincipal: null, remainingPrincipalAsOf: null };
  }
  const amount = parseGermanMoneyInput(raw);
  if (amount == null || amount < 0) return { ok: false, reason: "invalid" };
  const asOf = input.asOf.trim();
  const dated = MANUAL_LOAN_AS_OF_RE.test(asOf) ? asOf : input.today.trim();
  if (!MANUAL_LOAN_AS_OF_RE.test(dated)) {
    return { ok: false, reason: "invalid" };
  }
  return {
    ok: true,
    remainingPrincipal: amount,
    remainingPrincipalAsOf: dated,
  };
}

/** True when the draft would change the stored Restschuld or Stichtag. */
export function manualLoanPrincipalDraftChanged(input: {
  amountText: string;
  asOf: string;
  today: string;
  storedAmount: number | string | null | undefined;
  storedAsOf: string | null | undefined;
}): boolean {
  const patch = manualLoanPrincipalPatch(input);
  if (!patch.ok) return false;
  const storedRaw = input.storedAmount;
  const storedNumber =
    storedRaw == null || storedRaw === "" ? null : Number(storedRaw);
  const stored =
    storedNumber != null && Number.isFinite(storedNumber) ? storedNumber : null;
  const storedAsOf = input.storedAsOf?.trim() || null;
  if (patch.remainingPrincipal == null && stored == null) return false;
  return (
    patch.remainingPrincipal !== stored ||
    patch.remainingPrincipalAsOf !== storedAsOf
  );
}

export type LoanOriginalPrincipalPatch =
  | { ok: true; originalPrincipal: number | null }
  | { ok: false; reason: "invalid" };

/**
 * Darlehensbetrag from a typed amount. Blank clears; zero, negative or
 * unreadable text is invalid (the column holds only amounts above 0).
 */
export function loanOriginalPrincipalPatch(
  amountText: string,
): LoanOriginalPrincipalPatch {
  const raw = amountText.trim();
  if (!raw) return { ok: true, originalPrincipal: null };
  const amount = parseGermanMoneyInput(raw);
  if (amount == null || !Number.isFinite(amount) || amount <= 0) {
    return { ok: false, reason: "invalid" };
  }
  return { ok: true, originalPrincipal: amount };
}

/** True when the draft would change the stored Darlehensbetrag. */
export function loanOriginalPrincipalDraftChanged(input: {
  amountText: string;
  stored: number | string | null | undefined;
}): boolean {
  const patch = loanOriginalPrincipalPatch(input.amountText);
  if (!patch.ok) return false;
  const storedNumber =
    input.stored == null || input.stored === "" ? null : Number(input.stored);
  const stored =
    storedNumber != null && Number.isFinite(storedNumber) ? storedNumber : null;
  return patch.originalPrincipal !== stored;
}

export function accountHubFundingActionVariant(input: {
  accountType: string;
  positionCount?: number;
  /** See {@link AccountHubNavActionInput.hasBtcWatchConnection}. */
  hasBtcWatchConnection?: boolean | null;
  connectionStatus?: string | null;
  hasBankLink?: boolean;
  hasEtoroConnect?: boolean;
  hasWealthapiConnect?: boolean;
  hasIbkrConnect?: boolean;
}): AccountHubFundingActionVariant {
  if (accountHubSuppressOpeningBalance(input)) {
    return "hidden";
  }
  // Empty self-custody wallet: prefer gold on zpub connect; manual opening is outline.
  if (
    isBtcWalletAccountType(input.accountType) &&
    (input.positionCount ?? 0) === 0
  ) {
    return "secondary";
  }
  return "primary";
}

/** True when opening_balance / Add transaction must not be offered. */
export function accountHubSuppressOpeningBalance(input: {
  accountType: string;
  hasBtcWatchConnection?: boolean | null;
  connectionStatus?: string | null;
  hasBankLink?: boolean;
  hasEtoroConnect?: boolean;
  hasWealthapiConnect?: boolean;
  hasIbkrConnect?: boolean;
}): boolean {
  if (isIlliquidAccountType(input.accountType)) return true;
  if (
    btcWatchBlocksManualLedger(input.accountType, input.hasBtcWatchConnection)
  ) {
    return true;
  }
  if (input.accountType === "loan" || input.accountType === "other")
    return true;
  return accountLiveBookBlocksManualLedger(input);
}

/**
 * Open Banking AIS status for hub chrome.
 * BTC accounts never surface AIS in the hub (zpub lives in Watch-only).
 * Success stays quiet — only `error` is worth a soft line (not a badge pile).
 */
export function accountHubShowAisLinkError(input: {
  accountType: string;
  connectionStatus?: string | null;
}): boolean {
  if (isBtcAccountType(input.accountType)) return false;
  return input.connectionStatus === "error";
}

export type AccountHubPortemonnaieChrome = {
  showBankAis: boolean;
  showAisLinkError: boolean;
  showEmptyHint: boolean;
  showBooking: boolean;
  showStatement: boolean;
  showOpeningBalance: boolean;
  showEdit: boolean;
  /** 90-day logbook chart. A tin's stand is not that series. */
  showCashChart: boolean;
  /** Logbook transfer out. A tin is spent on Bargeld. */
  showWithdrawal: boolean;
  /** Outline row to /cash. */
  showCashPage: boolean;
};

export type AccountHubPortemonnaieChromeInput = AccountHubNavActionInput & {
  isPortemonnaie?: boolean | null;
  transactionCount?: number;
  actualsCount?: number;
  statementCount?: number;
  hasWatchOnly?: boolean;
  /** `accountCanAppearInBankAisMap`. Passed in so this file stays off the bank map. */
  canAppearInBankAis: boolean;
};

/**
 * A designated Portemonnaie keeps the cash book and drops the bank shell.
 * Bank verbinden, the AIS error, the statement-import hint, the 90-day
 * chart, Auszahlung erfassen, and Eröffnungssaldo stay off: the opening is
 * edited on the Bargeld page. Buchung, Auszug, the Bargeld link, and Konto
 * bearbeiten stay.
 * Same flag rule as `accountListIsPortemonnaie` (`bank_cash` plus the flag).
 */
export function accountHubPortemonnaieChrome(
  input: AccountHubPortemonnaieChromeInput,
): AccountHubPortemonnaieChrome {
  const wallet =
    input.accountType === "bank_cash" && input.isPortemonnaie === true;
  const isEmpty = accountSettingsLooksEmpty({
    positionCount: input.positionCount ?? 0,
    transactionCount: input.transactionCount ?? 0,
    actualsCount: input.actualsCount,
    statementCount: input.statementCount,
    hasBankLink: input.hasBankLink,
    hasWatchOnly: input.hasWatchOnly,
  });
  const suppressOpening = accountHubSuppressOpeningBalance(input);
  const opening =
    accountHubFundingActionVariant(input) !== "hidden" &&
    accountHubShowsOpeningBalanceRow(input);
  return {
    showBankAis: !wallet && input.canAppearInBankAis,
    showAisLinkError: !wallet && accountHubShowAisLinkError(input),
    showEmptyHint: isEmpty && !wallet && !suppressOpening,
    showBooking: accountHubNavActions(input).some(
      (action) =>
        action.id === "add_booking" || action.id === "enter_statement",
    ),
    showStatement: accountTypeFeedsActuals(input.accountType),
    showOpeningBalance: opening && !wallet,
    showEdit: true,
    showCashChart: !wallet,
    showWithdrawal: !wallet,
    showCashPage: wallet,
  };
}

/**
 * Calm header meta under account name — no badge chips.
 * e.g. "BTC Wallet · Manual · Max" or "Bank Cash · Connected · EUR · DE52 ···· 0043"
 */
export function buildAccountHubHeaderMeta(parts: {
  typeLabel: string;
  /** Manual / connected / watch-only — always qualify the source. */
  sourceLabel?: string | null;
  ownerLabel?: string | null;
  /** Multi-fiat cash only — never BTC. */
  currencyCode?: string | null;
  /** Masked IBAN when not already in the account name. */
  ibanLabel?: string | null;
}): string {
  const out: string[] = [];
  const type = parts.typeLabel.trim();
  if (type) out.push(type);
  const source = parts.sourceLabel?.trim();
  if (source) out.push(source);
  const owner = parts.ownerLabel?.trim();
  if (owner) out.push(owner);
  const code = parts.currencyCode?.trim().toUpperCase();
  if (code) out.push(code);
  const iban = parts.ibanLabel?.trim();
  if (iban) out.push(iban);
  return out.join(" · ");
}

/**
 * Details block — hide when Open Banking already owns identity
 * (linked or error). Manual / disconnected keep institution + IBAN here.
 */
export function accountHubShowsIdentitySection(
  connectionStatus?: string | null,
): boolean {
  return connectionStatus !== "connected" && connectionStatus !== "error";
}

/**
 * Watch-only (zpub) status block. Every self-custody wallet gets it, SHA-256
 * Bitcoin and Bitcoin XBT alike — the account type decides, never the chain.
 */
export function accountHubShowsBtcWatchStatus(accountType: string): boolean {
  return isBtcWalletAccountType(accountType);
}

/** Event count in the hub — cash/other Istwerte, depot/BTC Verlauf. */
export function accountHubShowsEventCount(accountType: string): boolean {
  return !isIlliquidAccountType(accountType);
}

/**
 * Hub events number — same ledger the jump opens.
 * Broker-cash (eToro / WealthAPI / IBKR) opens Verlauf, so count Verlauf.
 */
export function accountHubEventsCount(input: {
  accountType: string;
  transactionCount: number;
  actualsCount?: number;
  hasEtoroConnect?: boolean;
  hasWealthapiConnect?: boolean;
  hasIbkrConnect?: boolean;
}): number {
  if (isIlliquidAccountType(input.accountType)) return 0;
  const brokerCash =
    isCashAccountType(input.accountType) &&
    (Boolean(input.hasEtoroConnect) ||
      Boolean(input.hasWealthapiConnect) ||
      Boolean(input.hasIbkrConnect));
  if (brokerCash) return Math.max(0, input.transactionCount);
  if (accountTypeFeedsActuals(input.accountType)) {
    return Math.max(0, input.actualsCount ?? 0);
  }
  return Math.max(0, input.transactionCount);
}

/**
 * Type-aware secondary quick actions for the account hub sheet.
 *
 * Order:
 * 1. Buchung — Istwerte create for cash/`other`, Verlauf create for depot/BTC
 * 2. Funded cash / manual BTC wallet → record withdrawal (ledger out)
 *    (skipped when btc_wallet has live zpub — chain is SoT)
 * 3. Holdings present → type-aware Fleet deep link
 * 4. Cash / other → Actuals (never Verlauf). Depot / BTC → logbook last.
 *
 * Fleet is hidden when empty — Buchung already covers first funding.
 */
export function accountHubNavActions(
  account: AccountHubNavActionInput,
): AccountHubNavAction[] {
  if (isIlliquidAccountType(account.accountType)) return [];
  const actions: AccountHubNavAction[] = [];
  const booking = accountManualBookingAction(account);
  if (booking) {
    actions.push({
      id: booking.kind === "statement" ? "enter_statement" : "add_booking",
      href: booking.href,
    });
  }
  const hasPositions = (account.positionCount ?? 0) > 0;
  if (isEndValueDepot(account)) {
    if (hasPositions) {
      actions.push({
        id: "view_fleet_positions",
        href: `/fleet?view=statement&accountId=${account.id}`,
      });
    }
    return actions;
  }
  const aisOwnsCash = accountHubAisOwnsCash(account);
  const blockManualOut =
    btcWatchBlocksManualLedger(
      account.accountType,
      account.hasBtcWatchConnection,
    ) ||
    aisOwnsCash ||
    Boolean(account.hasEtoroConnect) ||
    Boolean(account.hasWealthapiConnect) ||
    Boolean(account.hasIbkrConnect);

  if (
    hasPositions &&
    isLedgerLogbookAccountType(account.accountType) &&
    !blockManualOut &&
    !isEndValueDepot(account)
  ) {
    actions.push({
      id: "record_withdrawal",
      href: `/log?create=1&accountId=${account.id}&type=transfer_out`,
    });
  }

  if (hasPositions) {
    if (isCashAccountType(account.accountType)) {
      // Hero already is the cash number — Fleet only when composition exists.
      if (
        accountHubShowsTreasuryComposition({
          cashValue: account.cashValue ?? 0,
          btcValue: account.btcValue ?? 0,
          xbtValue: account.xbtValue ?? 0,
          equitiesValue: account.equitiesValue ?? 0,
        })
      ) {
        actions.push({
          id: "view_cash_in_fleet",
          href: `/fleet?view=cash&accountId=${account.id}`,
        });
      }
    } else if (isBtcAccountType(account.accountType)) {
      const xbt =
        isBtcWalletAccountType(account.accountType) &&
        btcWalletChainOrBitcoin(account.network) === "xbt";
      actions.push({
        id: xbt ? "view_xbt_holdings" : "view_btc_holdings",
        href: `/fleet?view=${xbt ? "xbt" : "btc"}&accountId=${account.id}`,
      });
    } else {
      actions.push({
        id: "view_fleet_positions",
        href: `/fleet?accountId=${account.id}`,
      });
    }
  }

  if (accountTypeFeedsActuals(account.accountType)) {
    if (
      (account.hasEtoroConnect ||
        account.hasWealthapiConnect ||
        account.hasIbkrConnect) &&
      isCashAccountType(account.accountType)
    ) {
      actions.push({
        id: "view_logbook",
        href: `/log?accountId=${account.id}`,
      });
      return actions;
    }
    actions.push({
      id: "view_actuals",
      href: accountHubActualsHref(account.id),
    });
    return actions;
  }

  actions.push({
    id: "view_logbook",
    href: `/log?accountId=${account.id}`,
  });

  return actions;
}

/** Stats hint under Activity events — equity jargon only for portfolio accounts. */
export function accountHubLogbookEventsHintKey(
  accountType: string,
): "cash" | "other" | "btcWallet" | "btc" | "default" {
  if (isCashAccountType(accountType)) return "cash";
  if (accountType === "loan" || accountType === "other") return "other";
  if (isBtcWalletAccountType(accountType)) return "btcWallet";
  if (isBtcAccountType(accountType)) return "btc";
  return "default";
}

/**
 * Holdings/qty stat label for the overview panel.
 * - portfolio: instrument count (“Positions”)
 * - BTC wallet/exchange: open quantity (“Q'ty” / “Menge”)
 * - cash: balance jargon (column usually hidden)
 */
export function accountHubHoldingsLabelKey(
  accountType: string,
): "ledger" | "qty" | "default" {
  if (accountTypeFeedsActuals(accountType)) return "ledger";
  if (isBtcAccountType(accountType)) return "qty";
  return "default";
}

/**
 * Show the holdings/qty stat in the overview panel.
 * - Depot: instrument count
 * - BTC exchange / wallet: open BTC quantity
 * - Cash: single balance lives under Value — hide the column
 */
export function accountHubShowsPositionCount(accountType: string): boolean {
  if (isIlliquidAccountType(accountType)) return false;
  if (accountTypeFeedsActuals(accountType)) return false;
  return true;
}

/**
 * Region label for the overview stats `dl` (positions/qty + events).
 * Type-aware so cash (events only) does not claim “Positions”.
 */
export function accountHubActivityStatsAriaKey(
  accountType: string,
): "withPositions" | "withQty" | "eventsOnly" {
  if (accountTypeFeedsActuals(accountType)) return "eventsOnly";
  if (isBtcAccountType(accountType)) return "withQty";
  return "withPositions";
}

/**
 * Logbook net flow for equity books only.
 * BTC uses cost basis + unrealized vs live value (not cash-flow sum).
 */
export function accountHubShowsNetFlow(
  accountType: string,
  transactionCount: number,
): boolean {
  if (transactionCount <= 0) return false;
  if (accountTypeFeedsActuals(accountType)) return false;
  if (isBtcAccountType(accountType)) return false;
  return true;
}

/** BTC wallet/exchange: show Kaufwert + G/V under market value when cost exists. */
export function accountHubShowsCostVsLive(accountType: string): boolean {
  return isBtcAccountType(accountType);
}

/**
 * Live market value − cost basis (portfolio currency).
 * Null when cost is missing (e.g. chain-only watch with no buy history).
 */
export function accountHubUnrealizedVsCost(
  marketValue: number,
  costBasisBase: number,
): number | null {
  if (!(costBasisBase > 0) && !(marketValue > 0)) return null;
  if (!(costBasisBase > 0)) return null;
  return marketValue - costBasisBase;
}

/** Hide ~zero G/V — “vs Einstand: 0,00 €” is noise. */
export const ACCOUNT_HUB_UNREALIZED_EPS = 0.005;

/**
 * Relative flatness: if |Wert − Kaufwert| / max(Werte) is under this,
 * Kaufwert is a useless restatement of live value (common for pure zpub FX@spot).
 */
export const ACCOUNT_HUB_COST_FLAT_REL_EPS = 0.005;

export function accountHubShowUnrealizedPnl(
  unrealized: number | null | undefined,
): boolean {
  if (unrealized == null || !Number.isFinite(unrealized)) return false;
  return Math.abs(unrealized) >= ACCOUNT_HUB_UNREALIZED_EPS;
}

/**
 * Show Kaufwert (+ G/V when non-flat) under hero Wert.
 * Hide when cost missing, or when cost ≈ live (noise for chain-only wallets).
 */
export function accountHubShowCostBasisBlock(input: {
  marketValue: number;
  costBasisBase: number;
}): boolean {
  const cost = input.costBasisBase;
  const market = input.marketValue;
  if (!(cost > 0) || !Number.isFinite(cost)) return false;
  if (!(market > 0) || !Number.isFinite(market)) {
    // Live zero but cost exists — still not useful as “vs live”; hide.
    return false;
  }
  const abs = Math.abs(market - cost);
  if (abs < ACCOUNT_HUB_UNREALIZED_EPS) return false;
  const rel = abs / Math.max(market, cost);
  if (rel < ACCOUNT_HUB_COST_FLAT_REL_EPS) return false;
  return true;
}

/**
 * Hero and mobile-card money label: cash = balance; others = account market
 * value (not firm AUM). Mixed desktop list column stays the umbrella "value".
 */
export function accountHubValueLabelKey(
  accountType: string,
): "cash" | "yourValue" | "default" {
  if (isCashAccountType(accountType)) return "cash";
  if (isIlliquidAccountType(accountType)) return "yourValue";
  return "default";
}

/** Treasury strip only when two or more asset classes have value. */
export function accountHubShowsTreasuryComposition(input: {
  cashValue: number;
  btcValue: number;
  equitiesValue: number;
  xbtValue?: number;
}): boolean {
  const parts = [
    input.cashValue,
    input.btcValue,
    input.equitiesValue,
    input.xbtValue ?? 0,
  ].filter((value) => value > 0);
  return parts.length >= 2;
}
