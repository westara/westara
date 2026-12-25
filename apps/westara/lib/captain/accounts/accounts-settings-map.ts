import "server-only";

import { and, eq, sql } from "drizzle-orm";
import {
  normalizeInstitutionName,
  storedAccountIbanLast4,
} from "@/lib/captain/accounts/account-iban-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import {
  type AccountLinkExtras,
  type AccountLiveBookSources,
  accountListDisplayValue,
  accountTypeAccentColor,
  EMPTY_ACCOUNT_LIVE_BOOK_SOURCES,
} from "@/lib/captain/accounts/accounts-settings-shared";
import { parseIlliquidPhysicalMeta } from "@/lib/captain/accounts/illiquid-shared";
import { withLoanListValue } from "@/lib/captain/accounts/loan-list-shared";
import { isCashAccountType } from "@/lib/captain/accounts/logbook-defaults-shared";
import { bankAisAccountHubConnectionStatus } from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  addTreasuryHoldingValue,
  isBtcSymbol,
} from "@/lib/captain/bridge/treasury-shared";
import { classifyHoldingBucket } from "@/lib/captain/holdings/holding-bucket-shared";
import { isXbtForkSymbol } from "@/lib/captain/pricing/xbt-live-shared";
import { signedTransactionAmountEurSum } from "@/lib/captain/reports/transaction-amount-sql";
import { accounts, holdings, transactions } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import { normalizeAccountAttribution } from "@/lib/household/attribution-shared";
import { ledgerUserIdPredicate } from "@/lib/household/ledger-scope";

export const accountSettingsSelect = {
  id: accounts.id,
  userId: accounts.userId,
  name: accounts.name,
  slug: accounts.slug,
  accountType: accounts.accountType,
  nativeCurrency: accounts.nativeCurrency,
  ownerLabel: accounts.ownerLabel,
  attribution: accounts.attribution,
  color: accounts.color,
  connectionStatus: accounts.connectionStatus,
  isActive: accounts.isActive,
  householdId: accounts.householdId,
  iban: accounts.iban,
  ibanLast4: accounts.ibanLast4,
  institutionName: accounts.institutionName,
  externalAccountId: accounts.externalAccountId,
  network: accounts.network,
  notes: accounts.notes,
  yourValue: accounts.yourValue,
  valueAsOf: accounts.valueAsOf,
  purchaseAmount: accounts.purchaseAmount,
  purchaseDate: accounts.purchaseDate,
  includeInTotal: accounts.includeInTotal,
  savingsAccount: accounts.savingsAccount,
  statementBook: accounts.statementBook,
  linkedLoanAccountId: accounts.linkedLoanAccountId,
  illiquidMeta: accounts.illiquidMeta,
  remainingPrincipal: accounts.remainingPrincipal,
  remainingPrincipalAsOf: accounts.remainingPrincipalAsOf,
  originalPrincipal: accounts.originalPrincipal,
  isPortemonnaie: accounts.isPortemonnaie,
} as const;

export function toSettingsRow(
  row: {
    id: string;
    userId?: string;
    name: string;
    slug: string;
    accountType: string;
    ownerLabel: string | null;
    attribution: string;
    color: string | null;
    connectionStatus: string;
    isActive: boolean;
    isPortemonnaie?: boolean | null;
    nativeCurrency?: string | null;
    iban?: string | null;
    ibanLast4?: string | null;
    institutionName?: string | null;
    externalAccountId?: string | null;
    network?: string | null;
    notes?: string | null;
    yourValue?: string | number | null;
    valueAsOf?: string | null;
    purchaseAmount?: string | number | null;
    purchaseDate?: string | null;
    includeInTotal?: boolean | null;
    savingsAccount?: boolean | null;
    statementBook?: boolean | null;
    linkedLoanAccountId?: string | null;
    illiquidMeta?: unknown;
    remainingPrincipal?: string | number | null;
    remainingPrincipalAsOf?: string | null;
    originalPrincipal?: string | number | null;
    positionCount?: number | null;
    totalValue?: string | number | null;
    transactionCount?: number | null;
    netFlowEur?: string | number | null;
  },
  counts?: {
    positionCount: number;
    totalValue: number;
    costBasisBase?: number;
    transactionCount?: number;
    actualsCount?: number;
    actualsNet?: number;
    aisRemoteKind?: string | null;
    statementCount?: number;
    statementSleeveCount?: number;
    liveBookSources?: AccountLiveBookSources;
    hasBankLink?: boolean;
    hasWatchOnly?: boolean;
    hasEtoroConnect?: boolean;
    hasWealthapiConnect?: boolean;
    hasIbkrConnect?: boolean;
    institutionLogoUrl?: string | null;
    aisStatus?: string | null;
    aisLastError?: string | null;
    aisRemoteCount?: number;
    aisRemoteLabels?: string[];
    netFlowEur?: number;
    cashValue?: number;
    btcValue?: number;
    xbtValue?: number;
    btcQuantity?: number;
    xbtQuantity?: number;
    equitiesValue?: number;
    cashQuantityBySymbol?: Record<string, number>;
  },
): AccountSettingsRow {
  const accountType = String(row.accountType);
  const liveBookSources: AccountLiveBookSources = counts?.liveBookSources ?? {
    ais: counts?.hasBankLink ?? false,
    etoro: counts?.hasEtoroConnect ?? false,
    wealthapi: counts?.hasWealthapiConnect ?? false,
    ibkr: counts?.hasIbkrConnect ?? false,
  };
  const hasBankLink = liveBookSources.ais;
  const hasWatchOnly = counts?.hasWatchOnly ?? false;
  const connectionStatus = bankAisAccountHubConnectionStatus({
    connectionStatus: String(row.connectionStatus),
    aisStatus: counts?.aisStatus,
    aisLastError: counts?.aisLastError,
    otherLiveBook:
      liveBookSources.etoro ||
      liveBookSources.wealthapi ||
      liveBookSources.ibkr ||
      hasWatchOnly,
  });
  const positionCount = counts?.positionCount ?? row.positionCount ?? 0;
  const holdingsValue = counts?.totalValue ?? Number(row.totalValue ?? 0);
  const actualsCount = counts?.actualsCount ?? 0;
  const actualsNet = counts?.actualsNet ?? 0;
  const displayValue = accountListDisplayValue({
    accountType,
    holdingsValue,
    positionCount,
    actualsNet,
    actualsCount,
    connectionStatus,
    hasBankLink,
    remoteKind: counts?.aisRemoteKind,
    remainingPrincipal: row.remainingPrincipal,
    yourValue: row.yourValue,
  });
  const holdingsCash = counts?.cashValue ?? 0;
  const cashValue =
    isCashAccountType(accountType) && positionCount <= 0 && holdingsCash === 0
      ? displayValue
      : holdingsCash;
  const nativeCurrency = String(row.nativeCurrency ?? "EUR").toUpperCase();
  const nativeCashBalance =
    counts?.cashQuantityBySymbol?.[nativeCurrency] ?? null;
  const built = {
    id: row.id,
    userId: row.userId,
    name: row.name,
    slug: row.slug,
    accountType,
    nativeCurrency,
    ownerLabel: row.ownerLabel,
    attribution: normalizeAccountAttribution(row.attribution),
    color: accountTypeAccentColor(row.accountType),
    connectionStatus,
    isActive: row.isActive,
    isPortemonnaie: row.isPortemonnaie === true,
    iban: null,
    // Same derivation as the reconcile accept on the server (S2-11).
    ibanLast4: storedAccountIbanLast4(row),
    // `accounts.iban` only ever holds a full IBAN (legacy plaintext or
    // `enc:book:v1:` ciphertext), so non-empty works on revealed and
    // unrevealed rows alike. Last-4-only input lives in `ibanLast4`.
    hasStoredFullIban: Boolean(row.iban?.trim()),
    institutionName: normalizeInstitutionName(row.institutionName),
    institutionLogoUrl: counts?.institutionLogoUrl ?? null,
    externalRef: row.externalAccountId ?? null,
    network: row.network ?? null,
    notes: row.notes ?? null,
    positionCount,
    btcQuantity: counts?.btcQuantity ?? 0,
    xbtQuantity: counts?.xbtQuantity ?? 0,
    totalValue: displayValue,
    nativeCashBalance,
    costBasisBase: counts?.costBasisBase ?? 0,
    transactionCount: counts?.transactionCount ?? row.transactionCount ?? 0,
    actualsCount,
    actualsNet,
    statementCount: counts?.statementCount ?? 0,
    statementSleeveCount: counts?.statementSleeveCount ?? 0,
    hasBankLink,
    hasWatchOnly,
    hasEtoroConnect: liveBookSources.etoro,
    hasWealthapiConnect: liveBookSources.wealthapi,
    hasIbkrConnect: liveBookSources.ibkr,
    liveBookSources,
    aisRemoteCount: counts?.aisRemoteCount ?? 0,
    aisRemoteLabels: counts?.aisRemoteLabels ?? [],
    netFlowEur: counts?.netFlowEur ?? Number(row.netFlowEur ?? 0),
    cashValue,
    btcValue: counts?.btcValue ?? 0,
    xbtValue: counts?.xbtValue ?? 0,
    equitiesValue: counts?.equitiesValue ?? 0,
    yourValue:
      row.yourValue == null || row.yourValue === ""
        ? null
        : Number(row.yourValue),
    valueAsOf: row.valueAsOf ?? null,
    purchaseAmount:
      row.purchaseAmount == null || row.purchaseAmount === ""
        ? null
        : Number(row.purchaseAmount),
    purchaseDate: row.purchaseDate ?? null,
    includeInTotal: Boolean(row.includeInTotal),
    savingsAccount: row.savingsAccount ?? null,
    statementBook: row.statementBook === true,
    linkedLoanAccountId: row.linkedLoanAccountId ?? null,
    illiquidMeta: parseIlliquidPhysicalMeta(row.illiquidMeta),
    remainingPrincipal:
      row.remainingPrincipal == null || row.remainingPrincipal === ""
        ? null
        : Number(row.remainingPrincipal),
    remainingPrincipalAsOf: row.remainingPrincipalAsOf ?? null,
    originalPrincipal:
      row.originalPrincipal == null || row.originalPrincipal === ""
        ? null
        : Number(row.originalPrincipal),
    aisRemoteKind: counts?.aisRemoteKind ?? null,
  };
  return withLoanListValue(built);
}

export function extrasToRowCounts(extra: AccountLinkExtras | undefined) {
  return {
    actualsCount: extra?.actualsCount ?? 0,
    actualsNet: extra?.actualsNet ?? 0,
    statementCount: extra?.statementCount ?? 0,
    statementSleeveCount: extra?.statementSleeveCount ?? 0,
    liveBookSources: extra?.liveBookSources ?? EMPTY_ACCOUNT_LIVE_BOOK_SOURCES,
    hasWatchOnly: extra?.hasWatchOnly ?? false,
    institutionLogoUrl: extra?.institutionLogoUrl ?? null,
    aisStatus: extra?.aisStatus ?? null,
    aisLastError: extra?.aisLastError ?? null,
    aisRemoteCount: extra?.aisRemoteCount ?? 0,
    aisRemoteLabels: extra?.aisRemoteLabels ?? [],
    aisRemoteKind: extra?.aisRemoteKind ?? null,
  };
}

export async function fetchAccountHoldingBreakdowns(
  db: CaptainDb,
  userIds: readonly string[],
): Promise<
  Map<
    string,
    {
      cashValue: number;
      btcValue: number;
      xbtValue: number;
      equitiesValue: number;
      debtValue: number;
      btcQuantity: number;
      xbtQuantity: number;
      /** Cash quantity per symbol, in that symbol's own currency. */
      cashQuantityBySymbol: Record<string, number>;
    }
  >
> {
  const holdingRows = await db
    .select({
      accountId: holdings.accountId,
      symbol: holdings.symbol,
      assetClass: holdings.assetClass,
      marketValue: holdings.marketValue,
      quantity: holdings.quantity,
      accountType: accounts.accountType,
    })
    .from(holdings)
    .innerJoin(accounts, eq(holdings.accountId, accounts.id))
    .where(ledgerUserIdPredicate(holdings.userId, userIds));

  const byAccount = new Map<
    string,
    {
      cashValue: number;
      btcValue: number;
      xbtValue: number;
      equitiesValue: number;
      debtValue: number;
      btcQuantity: number;
      xbtQuantity: number;
      cashQuantityBySymbol: Record<string, number>;
    }
  >();

  for (const row of holdingRows) {
    const existing = byAccount.get(row.accountId) ?? {
      cashValue: 0,
      btcValue: 0,
      xbtValue: 0,
      equitiesValue: 0,
      debtValue: 0,
      btcQuantity: 0,
      xbtQuantity: 0,
      cashQuantityBySymbol: {},
    };
    const holding = {
      symbol: row.symbol,
      assetClass: String(row.assetClass),
      accountType: row.accountType,
      marketValue: Number(row.marketValue ?? 0),
    };
    addTreasuryHoldingValue(existing, holding);
    const bucket = classifyHoldingBucket(holding);
    if (bucket === "cash") {
      const qty = Number(row.quantity ?? 0);
      const cashSymbol = String(row.symbol ?? "")
        .trim()
        .toUpperCase();
      if (cashSymbol && Number.isFinite(qty)) {
        existing.cashQuantityBySymbol[cashSymbol] =
          (existing.cashQuantityBySymbol[cashSymbol] ?? 0) + qty;
      }
    }
    const qty = Number(row.quantity ?? 0);
    if (Number.isFinite(qty) && isBtcSymbol(row.symbol)) {
      existing.btcQuantity += qty;
    }
    if (Number.isFinite(qty) && isXbtForkSymbol(row.symbol)) {
      existing.xbtQuantity += qty;
    }
    byAccount.set(row.accountId, existing);
  }

  return byAccount;
}

export async function fetchAccountTransactionStats(
  db: CaptainDb,
  userIds: readonly string[],
  accountId?: string,
) {
  const conditions = [ledgerUserIdPredicate(transactions.userId, userIds)];
  if (accountId) conditions.push(eq(transactions.accountId, accountId));

  const rows = await db
    .select({
      accountId: transactions.accountId,
      transactionCount: sql<number>`count(*)::int`,
      netFlowEur: signedTransactionAmountEurSum,
    })
    .from(transactions)
    .where(and(...conditions))
    .groupBy(transactions.accountId);

  return new Map(
    rows.map((row) => [
      row.accountId,
      {
        transactionCount: row.transactionCount ?? 0,
        netFlowEur: Number(row.netFlowEur ?? 0),
      },
    ]),
  );
}
