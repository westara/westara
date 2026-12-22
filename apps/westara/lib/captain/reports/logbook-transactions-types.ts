import type { AssetClass, TransactionType } from "@/lib/captain/core/types";

export type LogbookInstrumentInput = {
  assetClass: AssetClass;
  pricingTicker: string;
  isin?: string | null;
  wkn?: string | null;
  coingeckoId?: string | null;
  verifyQuote?: boolean;
};

export type CreateLogbookTransactionInput = {
  accountId: string;
  symbol: string;
  name?: string | null;
  transactionType: TransactionType;
  transactionDate: string;
  quantity: number;
  price?: number | null;
  amountEur: number;
  currency?: string;
  fxRate?: number | null;
  fee?: number | null;
  tax?: number | null;
  exchange?: string | null;
  notes?: string | null;
  /** Stable reimport key. ATM deposits use `atm:{budgetTransactionId}`. */
  externalRef?: string | null;
  instrument?: LogbookInstrumentInput;
  /** When true, skip near-duplicate guard and insert anyway. */
  confirmDuplicate?: boolean;
  /** Caller rebuilds holdings once after a batch of inserts. */
  deferSideEffects?: boolean;
};

export type LogbookNearDuplicateMatch = {
  id: string;
  symbol: string;
  transactionType: TransactionType;
  transactionDate: string;
  quantity: number;
  price: number | null;
  amountEur: number;
  hasImportHash: boolean;
};

export class PossibleDuplicateLogbookError extends Error {
  readonly code = "POSSIBLE_DUPLICATE" as const;
  readonly matches: LogbookNearDuplicateMatch[];

  constructor(matches: LogbookNearDuplicateMatch[]) {
    super("POSSIBLE_DUPLICATE");
    this.name = "PossibleDuplicateLogbookError";
    this.matches = matches;
  }
}

export type UpdateLogbookTransactionInput = {
  accountId?: string;
  symbol?: string;
  name?: string | null;
  transactionType?: TransactionType;
  transactionDate?: string;
  quantity?: number;
  price?: number | null;
  amountEur?: number;
  currency?: string;
  fxRate?: number | null;
  fee?: number | null;
  tax?: number | null;
  exchange?: string | null;
  notes?: string | null;
  instrument?: LogbookInstrumentInput;
};

export type BulkPatchLogbookIdentifierField =
  | "symbol"
  | "name"
  | "exchange"
  | "accountId";

export type BulkPatchLogbookIdentifiersInput = {
  symbol?: string;
  name?: string | null;
  exchange?: string | null;
  accountId?: string;
};
