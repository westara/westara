export const CASH_SNAPSHOT_ERROR_CODES = {
  balanceMustBePositive: "balanceMustBePositive",
  dateMustBeIso: "dateMustBeIso",
  accountNotFound: "accountNotFound",
  cashAccountOnly: "cashAccountOnly",
  cashAccountNotEur: "cashAccountNotEur",
  cardAccountNotPositive: "cardAccountNotPositive",
  cardStatementOnGiro: "cardStatementOnGiro",
  ibanNotMatched: "ibanNotMatched",
  fxRateMissing: "fxRateMissing",
  staleAsOf: "staleAsOf",
} as const;

export type CashSnapshotErrorCode =
  (typeof CASH_SNAPSHOT_ERROR_CODES)[keyof typeof CASH_SNAPSHOT_ERROR_CODES];

export class CashSnapshotError extends Error {
  readonly code: CashSnapshotErrorCode;

  constructor(code: CashSnapshotErrorCode) {
    super(code);
    this.name = "CashSnapshotError";
    this.code = code;
  }
}

export function isCashSnapshotError(err: unknown): err is CashSnapshotError {
  return err instanceof CashSnapshotError;
}
