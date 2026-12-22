/**
 * First net-worth card on Übersicht — three steps, no bank connect.
 * Steps come from real accounts and the total already on the page.
 * Dismiss and the one-time celebration are a per-captain record, not a balance.
 */

import { isIlliquidAccountType } from "@/lib/captain/accounts/illiquid-shared";

export const FIRST_NET_WORTH_STEP_COUNT = 3;

export const FIRST_NET_WORTH_IMPORT_HREF = "/import";
export const FIRST_NET_WORTH_ACCOUNT_HREF = "/accounts";
export const FIRST_NET_WORTH_ASSET_HREF = "/accounts?view=illiquid";

/** Every link the card may render. None open a bank connection. */
export const FIRST_NET_WORTH_ACTION_HREFS = [
  FIRST_NET_WORTH_IMPORT_HREF,
  FIRST_NET_WORTH_ACCOUNT_HREF,
  FIRST_NET_WORTH_ASSET_HREF,
] as const;

const BANK_CONNECT_HREF =
  /connect=bank|bank-ais|open-banking|\/connect\/bank|bank verbinden/i;

export type FirstNetWorthStepId = "account" | "cash-or-asset" | "net-worth";

export type FirstNetWorthRecord =
  | "none"
  | "active"
  | "dismissed"
  | "celebrated";

export type FirstNetWorthCardPhase = "hidden" | "progress" | "celebrate";

/** Account row fields the card needs. Amounts stay on the wealth total. */
export type FirstNetWorthAccountInput = {
  isActive: boolean;
  accountType: string;
  connectionStatus: string;
  isPortemonnaie?: boolean;
  hasBankLink?: boolean;
  actualsCount?: number;
  positionCount?: number;
};

export type FirstNetWorthWealthInput = {
  /** Übersicht is showing a total built from this captain's numbers. */
  realTotalShown: boolean;
  /** That total. Null when it is not shown. Never a demo stand-in. */
  total: number | null;
  currency: string;
};

export type FirstNetWorthFacts = {
  hasFileImport: boolean;
  hasManualAccount: boolean;
  hasBargeldKonto: boolean;
  hasSachwert: boolean;
  realTotalShown: boolean;
  total: number | null;
  currency: string;
};

export type FirstNetWorthProgress = {
  steps: { id: FirstNetWorthStepId; done: boolean }[];
  /** 1-based step the captain is on. Stays 3 while the total is waiting. */
  currentStep: 1 | 2 | 3;
  totalSteps: 3;
};

export function firstNetWorthHrefIsBankConnect(href: string): boolean {
  return BANK_CONNECT_HREF.test(href);
}

export function isManualFirstNetWorthAccount(
  row: FirstNetWorthAccountInput,
): boolean {
  if (!row.isActive || row.isPortemonnaie || row.hasBankLink) return false;
  const status = row.connectionStatus.trim().toLowerCase();
  return status === "manual" || status === "";
}

/** CSV/CAMT actuals, or a depot file that created positions. Not a live bank link. */
export function isFileImportAccount(row: FirstNetWorthAccountInput): boolean {
  if (!row.isActive || row.hasBankLink) return false;
  if ((row.actualsCount ?? 0) > 0) return true;
  return row.accountType === "bank_portfolio" && (row.positionCount ?? 0) > 0;
}

export function isBargeldKontoAccount(row: FirstNetWorthAccountInput): boolean {
  return row.isActive && !row.isPortemonnaie && row.accountType === "bank_cash";
}

export function isSachwertAccount(row: FirstNetWorthAccountInput): boolean {
  return row.isActive && isIlliquidAccountType(row.accountType);
}

export function buildFirstNetWorthFacts(
  accounts: readonly FirstNetWorthAccountInput[],
  wealth: FirstNetWorthWealthInput,
): FirstNetWorthFacts {
  let hasFileImport = false;
  let hasManualAccount = false;
  let hasBargeldKonto = false;
  let hasSachwert = false;
  for (const row of accounts) {
    if (isFileImportAccount(row)) hasFileImport = true;
    if (isManualFirstNetWorthAccount(row)) hasManualAccount = true;
    if (isBargeldKontoAccount(row)) hasBargeldKonto = true;
    if (isSachwertAccount(row)) hasSachwert = true;
  }
  const realTotalShown = wealth.realTotalShown && wealth.total != null;
  return {
    hasFileImport,
    hasManualAccount,
    hasBargeldKonto,
    hasSachwert,
    realTotalShown,
    total: realTotalShown ? wealth.total : null,
    currency: wealth.currency.trim().toUpperCase() || "EUR",
  };
}

/** Übersicht inputs → the three-step facts. Amounts stay off the card until shown. */
export function bridgeFirstNetWorthFacts(
  accounts: readonly FirstNetWorthAccountInput[],
  bridge: {
    hasFleetData: boolean;
    illiquidNet: number;
    receivableNet: number;
    treasury: { cashValue: number };
    baseCurrency: string;
  },
  showWealthChapter: boolean,
  loanTotal: number,
  total: number,
): FirstNetWorthFacts {
  const realTotalShown = realNetWorthIsShown({
    showWealthChapter,
    hasFleetData: bridge.hasFleetData,
    illiquidNet: bridge.illiquidNet,
    receivableNet: bridge.receivableNet,
    loanTotal,
    cashValue: bridge.treasury.cashValue,
  });
  return buildFirstNetWorthFacts(accounts, {
    realTotalShown,
    total: realTotalShown ? total : null,
    currency: bridge.baseCurrency,
  });
}

/** Facts plus the morning-story fields Übersicht already has. */
export function bridgeMorningStoryInput<TSnapshot, TFeatures>(
  onboardingSnapshot: TSnapshot,
  features: TFeatures,
  accounts: readonly FirstNetWorthAccountInput[],
  bridge: {
    hasFleetData: boolean;
    illiquidNet: number;
    receivableNet: number;
    treasury: { cashValue: number };
    baseCurrency: string;
  },
  showWealthChapter: boolean,
  loanTotal: number,
  total: number,
) {
  return {
    onboardingSnapshot,
    features,
    firstNetWorthFacts: bridgeFirstNetWorthFacts(
      accounts,
      bridge,
      showWealthChapter,
      loanTotal,
      total,
    ),
  };
}

export function realNetWorthIsShown(input: {
  showWealthChapter: boolean;
  hasFleetData: boolean;
  illiquidNet: number;
  receivableNet: number;
  loanTotal: number;
  cashValue: number;
}): boolean {
  if (!input.showWealthChapter) return false;
  return (
    input.hasFleetData ||
    input.illiquidNet !== 0 ||
    input.receivableNet !== 0 ||
    input.loanTotal !== 0 ||
    input.cashValue !== 0
  );
}

export function resolveFirstNetWorthProgress(
  facts: FirstNetWorthFacts,
): FirstNetWorthProgress {
  const account = facts.hasFileImport || facts.hasManualAccount;
  const cashOrAsset = facts.hasBargeldKonto || facts.hasSachwert;
  const steps = [
    { id: "account" as const, done: account },
    { id: "cash-or-asset" as const, done: cashOrAsset },
    { id: "net-worth" as const, done: facts.realTotalShown },
  ];
  const currentStep: 1 | 2 | 3 = !account ? 1 : !cashOrAsset ? 2 : 3;
  return {
    steps,
    currentStep,
    totalSteps: FIRST_NET_WORTH_STEP_COUNT,
  };
}

/** Steps already finished. The bar and the meta line use this, not the step the captain is on. */
export function countFirstNetWorthStepsDone(
  progress: FirstNetWorthProgress,
): number {
  let done = 0;
  for (const step of progress.steps) {
    if (step.done) done += 1;
  }
  return done;
}

/**
 * Existing books that already have a total stay hidden.
 * The celebration shows once, after this card was already in progress.
 * Dismiss and the closed celebration stay hidden.
 */
export function resolveFirstNetWorthCardPhase(
  facts: FirstNetWorthFacts,
  record: FirstNetWorthRecord,
): FirstNetWorthCardPhase {
  if (record === "dismissed" || record === "celebrated") return "hidden";
  if (facts.realTotalShown) {
    return record === "active" ? "celebrate" : "hidden";
  }
  return "progress";
}

export function formatFirstNetWorthProgressLabel(
  template: string,
  doneCount: number,
  totalSteps = FIRST_NET_WORTH_STEP_COUNT,
): string {
  const left = Math.max(0, totalSteps - doneCount);
  return template
    .replaceAll("{done}", String(doneCount))
    .replaceAll("{total}", String(totalSteps))
    .replaceAll("{left}", String(left));
}
