import { isIlliquidAccountType } from "@/lib/captain/accounts/illiquid-shared";
import { accountTypeFeedsActuals } from "@/lib/captain/accounts/logbook-defaults-shared";

/**
 * What is still attached to a Captain account — used by delete confirm + server.
 */

export type AccountLinkedInventory = {
  holdings: number;
  activity: number;
  actuals: number;
  statements: number;
  bankLink: boolean;
  watchOnly: boolean;
};

export function emptyAccountLinkedInventory(): AccountLinkedInventory {
  return {
    holdings: 0,
    activity: 0,
    actuals: 0,
    statements: 0,
    bankLink: false,
    watchOnly: false,
  };
}

export function accountLinkedInventoryIsEmpty(
  inventory: AccountLinkedInventory,
): boolean {
  return (
    inventory.holdings <= 0 &&
    inventory.activity <= 0 &&
    inventory.actuals <= 0 &&
    inventory.statements <= 0 &&
    !inventory.bankLink &&
    !inventory.watchOnly
  );
}

export function accountSettingsLooksEmpty(account: {
  positionCount: number;
  transactionCount: number;
  actualsCount?: number;
  statementCount?: number;
  hasBankLink?: boolean;
  hasWatchOnly?: boolean;
}): boolean {
  return accountLinkedInventoryIsEmpty(
    accountLinkedInventoryFromSettings(account),
  );
}

export function accountLinkedInventoryFromSettings(account: {
  positionCount: number;
  transactionCount: number;
  actualsCount?: number;
  statementCount?: number;
  hasBankLink?: boolean;
  hasWatchOnly?: boolean;
}): AccountLinkedInventory {
  return {
    holdings: account.positionCount,
    activity: account.transactionCount,
    actuals: account.actualsCount ?? 0,
    statements: account.statementCount ?? 0,
    bankLink: Boolean(account.hasBankLink),
    watchOnly: Boolean(account.hasWatchOnly),
  };
}

/** Istwerte, Verlauf, or statement checks — what delete can move onto another Konto. */
export function accountLinkedInventoryHasBookings(
  inventory: AccountLinkedInventory,
): boolean {
  return (
    inventory.activity > 0 || inventory.actuals > 0 || inventory.statements > 0
  );
}

function normalizeAccountNativeCurrencyCode(value?: string | null): string {
  const code = value?.trim().toUpperCase() ?? "";
  return /^[A-Z]{3}$/.test(code) ? code : "EUR";
}

/**
 * Cash/loan bookings may land on any Actuals host of the same currency.
 * Depot and BTC stay on the same type. Illiquid never hosts bookings.
 */
export function accountDeleteReassignCompatible(input: {
  sourceType: string;
  targetType: string;
  sourceCurrency?: string | null;
  targetCurrency?: string | null;
}): boolean {
  if (
    isIlliquidAccountType(input.sourceType) ||
    isIlliquidAccountType(input.targetType)
  ) {
    return false;
  }
  if (
    normalizeAccountNativeCurrencyCode(input.sourceCurrency) !==
    normalizeAccountNativeCurrencyCode(input.targetCurrency)
  ) {
    return false;
  }
  if (accountTypeFeedsActuals(input.sourceType)) {
    return accountTypeFeedsActuals(input.targetType);
  }
  return input.sourceType === input.targetType;
}

export type AccountDeleteReassignCandidate = {
  id: string;
  accountType: string;
  nativeCurrency: string;
  ownerLabel?: string | null;
  isActive?: boolean;
};

export function accountDeleteReassignCandidates<
  T extends AccountDeleteReassignCandidate,
>(source: T, accounts: readonly T[]): T[] {
  const owner = (source.ownerLabel ?? "").trim();
  if (!owner) return [];
  return accounts.filter(
    (row) =>
      row.id !== source.id &&
      row.isActive !== false &&
      (row.ownerLabel ?? "").trim() === owner &&
      accountDeleteReassignCompatible({
        sourceType: source.accountType,
        targetType: row.accountType,
        sourceCurrency: source.nativeCurrency,
        targetCurrency: row.nativeCurrency,
      }),
  );
}
