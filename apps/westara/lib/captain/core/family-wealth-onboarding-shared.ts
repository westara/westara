/** Client-safe progressive onboarding — full-picture household + investments. */

import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { accountTypeFeedsActuals } from "@/lib/captain/accounts/logbook-defaults-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { DEFAULT_CAPTAIN_FOCUS } from "@/lib/captain/core/captain-focus-shared";
import { createKeyedObjectSnapshotCache } from "@/lib/react/sync-external-store-shared";

export const FAMILY_WEALTH_ONBOARDING_DISMISSED_KEY =
  "captain.family-wealth.onboarding.dismissed";

export const FAMILY_WEALTH_ONBOARDING_COMPLETED_KEY =
  "captain.family-wealth.onboarding.completed";

export const FAMILY_WEALTH_ONBOARDING_CHANGE_EVENT =
  "captain-family-wealth-onboarding-change";

/** Accounts hub — create cash or portfolio shells before logbook capture. */
export const FAMILY_WEALTH_ACCOUNTS_HREF = "/accounts";

/** Logbook create deep link — only when a trade-capable account exists. */
export const FAMILY_WEALTH_LOG_TRADE_HREF = "/log?create=1";

export type FamilyWealthOnboardingStep =
  | "log-spending"
  | "setup-cash-account"
  | "link-cash"
  | "setup-portfolio-account"
  | "add-investments"
  | "complete";

export type FamilyWealthOnboardingSnapshot = {
  hasPortfolio: boolean;
  hasHousehold: boolean;
  /**
   * One booking of the captain's own: imported, synced, or entered by hand.
   * Demo or starter rows and a plan amount do not count. Ticks the Einrichten
   * step "Buchungen holen".
   */
  hasRealBooking?: boolean;
  /** At least one account row under Accounts. */
  hasAnyAccount: boolean;
  /**
   * At least one non-cash account that can hold trades / investments
   * (portfolio, BTC, or other) — required before equity logbook capture.
   */
  hasPortfolioAccount: boolean;
  /**
   * A Depot or a Bitcoin wallet / exchange (2026-12-21). „Depot
   * hinzugefügt“ needs one: a Giro balance or a Sachwert alone is not a
   * depot. Optional so older snapshots keep reading.
   */
  hasInvestmentAccount?: boolean;
  /**
   * Core setup was stamped complete once (`setup_core_completed_at`). A
   * finished setup stays finished when a step gets stricter: the Depot step
   * no longer reopens for captains who were done before (2026-12-21).
   */
  setupCoreCompleted?: boolean;
  hasCashLinked: boolean;
  hasBudgetRules: boolean;
  hasRecentActuals: boolean;
  /** At least one fleet account configured (cash or portfolio). */
  hasFleetPositions: boolean;
  /** Logbook or budget activity within the last 14 days. */
  hasRecentActivity: boolean;
  /** Active/error Bitcoin watch-only connection (zpub). */
  hasBtcWatchConnected: boolean;
  /** At least one linked Open Banking AIS connection (consent). */
  hasOpenBankingConnected?: boolean;
  /** Every linked remote is assigned or skipped. */
  hasOpenBankingMapped?: boolean;
  /** Assigned remotes have a first fetch — or all remotes were skipped. */
  hasOpenBankingSynced?: boolean;
  /**
   * Household has a second member or a pending partner invite
   * (Getting started “invite family” step).
   */
  hasFamilyMember: boolean;
  /** At least one budget line with planned amount this household year. */
  hasBudgetPlan: boolean;
  /**
   * Owned household display name (null when no household row yet).
   * Used by the Einrichten household-name step.
   */
  householdName: string | null;
  /**
   * Suggested name from the captain email local-part (before @).
   * Prefills the household-name field when `householdName` is empty.
   */
  suggestedHouseholdName: string;
  year: number;
  month: number;
};

/** Default tracking fields for tests and partial fixtures. */
export function emptyTrackingSnapshotFields(): Pick<
  FamilyWealthOnboardingSnapshot,
  | "hasBudgetRules"
  | "hasRecentActuals"
  | "hasFleetPositions"
  | "hasRecentActivity"
  | "hasPortfolioAccount"
  | "hasBtcWatchConnected"
  | "hasOpenBankingConnected"
  | "hasOpenBankingMapped"
  | "hasOpenBankingSynced"
  | "hasFamilyMember"
  | "hasBudgetPlan"
  | "hasRealBooking"
  | "householdName"
  | "suggestedHouseholdName"
> {
  return {
    hasBudgetRules: false,
    hasRecentActuals: false,
    hasFleetPositions: false,
    hasRecentActivity: false,
    hasPortfolioAccount: false,
    hasBtcWatchConnected: false,
    hasOpenBankingConnected: false,
    hasOpenBankingMapped: false,
    hasOpenBankingSynced: false,
    hasFamilyMember: false,
    hasBudgetPlan: false,
    hasRealBooking: false,
    householdName: null,
    suggestedHouseholdName: "Household",
  };
}

export function resolveHasAnyAccount(accounts: readonly unknown[]): boolean {
  return accounts.length > 0;
}

/** Account types that hold investments: a Depot or Bitcoin. */
const INVESTMENT_ACCOUNT_TYPES = new Set([
  "bank_portfolio",
  "btc_wallet",
  "btc_exchange",
]);

export function resolveHasInvestmentAccount(
  accounts: Pick<AccountSettingsRow, "accountType">[],
): boolean {
  return accounts.some((account) =>
    INVESTMENT_ACCOUNT_TYPES.has(account.accountType ?? ""),
  );
}

/**
 * True when the captain has a trade/investable account (not cash/`other`).
 * Equity and most investment logbook sheets need this; cash and loan shells
 * alone are not enough.
 */
export function resolveHasPortfolioAccount(
  accounts: Pick<AccountSettingsRow, "accountType">[],
): boolean {
  return accounts.some(
    (account) => !accountTypeFeedsActuals(account.accountType),
  );
}

/** True when treasury cash or an account reports a cash balance (not just an empty shell). */
export function resolveCashLinked(
  accounts: Pick<AccountSettingsRow, "cashValue">[],
  cashOnHand: number,
): boolean {
  if (cashOnHand > 0) return true;
  return accounts.some((account) => account.cashValue > 0);
}

export function resolveFleetAccountsLinked(
  accounts: Pick<
    AccountSettingsRow,
    "accountType" | "positionCount" | "transactionCount"
  >[],
): boolean {
  return accounts.some(
    (account) =>
      account.accountType === "bank_portfolio" ||
      account.accountType === "bank_cash" ||
      account.accountType === "credit_card" ||
      (account.positionCount ?? 0) > 0 ||
      (account.transactionCount ?? 0) > 0,
  );
}

/**
 * Deep link for “log a trade / first investment”.
 * Routes to Accounts when no trade-capable account exists yet.
 */
export function resolveInvestCaptureHref(
  snapshot: Pick<FamilyWealthOnboardingSnapshot, "hasPortfolioAccount">,
): typeof FAMILY_WEALTH_ACCOUNTS_HREF | typeof FAMILY_WEALTH_LOG_TRADE_HREF {
  return snapshot.hasPortfolioAccount
    ? FAMILY_WEALTH_LOG_TRADE_HREF
    : FAMILY_WEALTH_ACCOUNTS_HREF;
}

/**
 * Rewrite bare logbook-create deep links when no trade-capable account exists.
 * Account-scoped creates (`accountId=`) are left alone — that account already exists.
 */
export function rewriteInvestCaptureHref(
  href: string,
  hasPortfolioAccount: boolean,
): string {
  if (hasPortfolioAccount) return href;
  if (!href.startsWith("/log")) return href;

  const queryIndex = href.indexOf("?");
  const search = queryIndex >= 0 ? href.slice(queryIndex + 1) : "";
  const params = new URLSearchParams(search);
  if (params.get("accountId")?.trim()) return href;
  if (params.get("create") === "1") return FAMILY_WEALTH_ACCOUNTS_HREF;
  return href;
}

/** True when a href is a bare logbook create (no account scope). */
export function isBareLogbookCreateHref(href: string): boolean {
  if (!href.startsWith("/log")) return false;
  const queryIndex = href.indexOf("?");
  const search = queryIndex >= 0 ? href.slice(queryIndex + 1) : "";
  const params = new URLSearchParams(search);
  return params.get("create") === "1" && !params.get("accountId")?.trim();
}

export function subscribeFamilyWealthOnboarding(
  onStoreChange: () => void,
): () => void {
  const handler = () => onStoreChange();
  window.addEventListener(FAMILY_WEALTH_ONBOARDING_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(FAMILY_WEALTH_ONBOARDING_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

function readFlag(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string, value: boolean): void {
  if (typeof window === "undefined") return;
  try {
    const alreadySet = window.localStorage.getItem(key) === "1";
    if (value && alreadySet) return;
    if (!value && !alreadySet) return;
    if (value) {
      window.localStorage.setItem(key, "1");
    } else {
      window.localStorage.removeItem(key);
    }
    window.dispatchEvent(new Event(FAMILY_WEALTH_ONBOARDING_CHANGE_EVENT));
  } catch {
    // Private browsing or quota — ignore.
  }
}

export type FamilyWealthOnboardingClientState = {
  dismissed: boolean;
  completed: boolean;
};

const SERVER_ONBOARDING_CLIENT_STATE: FamilyWealthOnboardingClientState = {
  dismissed: false,
  completed: false,
};

function familyWealthOnboardingClientStateKey(
  state: FamilyWealthOnboardingClientState,
): string {
  return `${state.dismissed ? 1 : 0}|${state.completed ? 1 : 0}`;
}

const familyWealthOnboardingClientStateCache = createKeyedObjectSnapshotCache(
  (): FamilyWealthOnboardingClientState => ({
    dismissed: readFamilyWealthOnboardingDismissed(),
    completed: readFamilyWealthOnboardingCompleted(),
  }),
  familyWealthOnboardingClientStateKey,
  SERVER_ONBOARDING_CLIENT_STATE,
);

/** Stable snapshot for useSyncExternalStore — must not allocate each call. */
export function getFamilyWealthOnboardingClientState(): FamilyWealthOnboardingClientState {
  return familyWealthOnboardingClientStateCache.getClientSnapshot();
}

export function getFamilyWealthOnboardingServerState(): FamilyWealthOnboardingClientState {
  return familyWealthOnboardingClientStateCache.getServerSnapshot();
}

export function readFamilyWealthOnboardingDismissed(): boolean {
  return readFlag(FAMILY_WEALTH_ONBOARDING_DISMISSED_KEY);
}

export function readFamilyWealthOnboardingCompleted(): boolean {
  return readFlag(FAMILY_WEALTH_ONBOARDING_COMPLETED_KEY);
}

export function dismissFamilyWealthOnboarding(): void {
  writeFlag(FAMILY_WEALTH_ONBOARDING_DISMISSED_KEY, true);
}

export function completeFamilyWealthOnboarding(): void {
  writeFlag(FAMILY_WEALTH_ONBOARDING_COMPLETED_KEY, true);
}

type FamilyWealthPictureInput = Pick<
  FamilyWealthOnboardingSnapshot,
  "hasPortfolio" | "hasHousehold"
> &
  Partial<Pick<FamilyWealthOnboardingSnapshot, "hasCashLinked">>;

type FamilyWealthStepInput = Pick<
  FamilyWealthOnboardingSnapshot,
  | "hasHousehold"
  | "hasCashLinked"
  | "hasPortfolio"
  | "hasAnyAccount"
  | "hasPortfolioAccount"
>;

/** True when the captain's focus pillars are satisfied. */
export function isFamilyWealthPictureComplete(
  snapshot: FamilyWealthPictureInput,
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): boolean {
  if (focus === "household") {
    return snapshot.hasHousehold && (snapshot.hasCashLinked ?? false);
  }
  if (focus === "portfolio") {
    return snapshot.hasPortfolio;
  }
  return snapshot.hasPortfolio && snapshot.hasHousehold;
}

/**
 * Next gentle nudge — focus-aware and account-gated.
 * Household focus never surfaces equity / investment steps.
 * Trade capture is never suggested before a portfolio-capable account exists.
 */
export function resolveFamilyWealthOnboardingStep(
  snapshot: FamilyWealthStepInput,
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): FamilyWealthOnboardingStep {
  if (focus === "household") {
    if (!snapshot.hasHousehold) return "log-spending";
    if (!snapshot.hasCashLinked) {
      return snapshot.hasAnyAccount ? "link-cash" : "setup-cash-account";
    }
    return "complete";
  }

  if (focus === "portfolio") {
    if (!snapshot.hasPortfolioAccount) return "setup-portfolio-account";
    if (!snapshot.hasPortfolio) return "add-investments";
    return "complete";
  }

  // Unified: household first, then cash, then portfolio account, then investments.
  if (!snapshot.hasHousehold) return "log-spending";
  if (!snapshot.hasCashLinked) {
    return snapshot.hasAnyAccount ? "link-cash" : "setup-cash-account";
  }
  if (!snapshot.hasPortfolioAccount) return "setup-portfolio-account";
  if (!snapshot.hasPortfolio) return "add-investments";
  return "complete";
}

export function shouldShowFamilyWealthOnboarding(
  snapshot: FamilyWealthPictureInput,
  options?: {
    dismissed?: boolean;
    completed?: boolean;
    focus?: CaptainFocus;
  },
): boolean {
  if (options?.dismissed || options?.completed) return false;
  const focus = options?.focus ?? DEFAULT_CAPTAIN_FOCUS;
  return !isFamilyWealthPictureComplete(snapshot, focus);
}

/**
 * No balance, booking, holding or connection of any kind yet. False while the
 * snapshot is not there: nobody with figures is taken for a new captain.
 */
export function lacksOwnFigures(
  snapshot:
    | Pick<
        FamilyWealthOnboardingSnapshot,
        | "hasCashLinked"
        | "hasRealBooking"
        | "hasPortfolio"
        | "hasBtcWatchConnected"
        | "hasOpenBankingConnected"
      >
    | null
    | undefined,
): boolean {
  if (!snapshot) return false;
  return !(
    snapshot.hasCashLinked ||
    snapshot.hasRealBooking ||
    snapshot.hasPortfolio ||
    snapshot.hasBtcWatchConnected ||
    snapshot.hasOpenBankingConnected
  );
}
