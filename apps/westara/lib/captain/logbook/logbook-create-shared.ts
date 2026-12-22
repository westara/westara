import {
  cashLogbookTransactionType,
  isCashAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import {
  formatNumberForGermanInput,
  parseNumber,
} from "@/lib/captain/core/number-input-shared";
import type { TransactionType } from "@/lib/captain/core/types";
import { TRANSACTION_TYPE_OPTIONS } from "@/lib/captain/reports/logbook-form-shared";

const LOGBOOK_CREATE_TYPES = new Set(
  TRANSACTION_TYPE_OPTIONS.map((option) => option.value),
);

export type LogbookCreateDraft = {
  accountId?: string;
  transactionType?: TransactionType;
  symbol?: string;
  /** Ledger quantity / cash amount field — German input format. */
  quantity?: string;
  amountEur?: string;
  notes?: string;
};

export function parseLogbookCreateType(
  value?: string | null,
): TransactionType | undefined {
  const trimmed = value?.trim();
  if (!trimmed || !LOGBOOK_CREATE_TYPES.has(trimmed as TransactionType)) {
    return undefined;
  }
  return trimmed as TransactionType;
}

export function formatLogbookCreateAmountInput(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "";
  return formatNumberForGermanInput(amount, {
    maxFractionDigits: 2,
    minFractionDigits: 0,
    trimTrailingZeros: true,
    grouping: false,
  });
}

export function parseLogbookCreateAmountParam(
  value?: string | null,
): number | undefined {
  const parsed = parseNumber(value);
  if (parsed == null || parsed <= 0) return undefined;
  return parsed;
}

export function buildLogbookCreateHref(draft: LogbookCreateDraft): string {
  const params = new URLSearchParams({ create: "1" });
  if (draft.transactionType) {
    params.set("type", draft.transactionType);
  }
  if (draft.accountId?.trim()) {
    params.set("accountId", draft.accountId.trim());
  }
  if (draft.symbol?.trim()) {
    params.set("symbol", draft.symbol.trim().toUpperCase());
  }
  const amount = parseLogbookCreateAmountParam(
    draft.amountEur ?? draft.quantity,
  );
  if (amount != null) {
    params.set("amount", String(amount));
  }
  const notes = draft.notes?.trim();
  if (notes) {
    params.set("notes", notes);
  }
  return `/log?${params.toString()}`;
}

export function parseLogbookCreateDraftFromSearchParams(input: {
  accountId?: string | null;
  type?: string | null;
  symbol?: string | null;
  amount?: string | null;
  notes?: string | null;
}): LogbookCreateDraft | undefined {
  const transactionType = parseLogbookCreateType(input.type);
  const accountId = input.accountId?.trim() || undefined;
  const symbol = input.symbol?.trim().toUpperCase() || undefined;
  const amount = parseLogbookCreateAmountParam(input.amount);
  const formattedAmount =
    amount != null ? formatLogbookCreateAmountInput(amount) : undefined;
  const notes = input.notes?.trim() || undefined;

  if (!transactionType && !accountId && !symbol && !formattedAmount && !notes) {
    return undefined;
  }

  return {
    accountId,
    transactionType,
    symbol,
    quantity: formattedAmount,
    amountEur: formattedAmount,
    notes,
  };
}

/** Params consumed when opening the create sheet — strip after apply. */
export const LOGBOOK_CREATE_CONSUMED_PARAMS = [
  "create",
  "type",
  "amount",
  "notes",
  "symbol",
] as const;

export function stripLogbookCreateConsumedParams(
  params: URLSearchParams,
): void {
  for (const key of LOGBOOK_CREATE_CONSUMED_PARAMS) {
    params.delete(key);
  }
}

export function resolveCashLogbookCreateDraft(input: {
  accountId: string;
  transactionCount: number;
  /** Account native currency — multi-fiat cash symbol (default EUR). */
  nativeCurrency?: string | null;
  suggestedAmount?: number;
  notes?: string;
}): LogbookCreateDraft {
  const transactionType = cashLogbookTransactionType(input.transactionCount);
  const formattedAmount =
    input.suggestedAmount != null
      ? formatLogbookCreateAmountInput(input.suggestedAmount)
      : undefined;
  const symbol = input.nativeCurrency?.trim().toUpperCase() || "EUR";

  return {
    accountId: input.accountId,
    transactionType,
    symbol: /^[A-Z]{3}$/.test(symbol) ? symbol : "EUR",
    quantity: formattedAmount,
    amountEur: formattedAmount,
    notes: input.notes?.trim() || undefined,
  };
}

export function pickPrimaryCashAccountForLogbook(
  accounts: ReadonlyArray<{ id: string; accountType: string }>,
  transactionCounts: Readonly<Record<string, number>>,
): { accountId: string; transactionCount: number } | null {
  const cashAccounts = accounts.filter((account) =>
    isCashAccountType(account.accountType),
  );
  if (cashAccounts.length === 0) return null;

  const sorted = [...cashAccounts].sort((left, right) => {
    const rightCount = transactionCounts[right.id] ?? 0;
    const leftCount = transactionCounts[left.id] ?? 0;
    if (rightCount !== leftCount) return rightCount - leftCount;
    return left.id.localeCompare(right.id);
  });

  const primary = sorted[0];
  return {
    accountId: primary.id,
    transactionCount: transactionCounts[primary.id] ?? 0,
  };
}
