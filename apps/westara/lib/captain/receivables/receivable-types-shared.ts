/** Client-safe loans-given view. Borrower labels stay on the account row. */

export type ReceivablePlanKind = "one_off" | "monthly" | "open";

export type ReceivableClosedReason = "repaid" | "forgiven" | "written_off";

export type ReceivableEventKind =
  | "payout"
  | "repayment"
  | "interest"
  | "forgiveness"
  | "write_off"
  | "adjustment";

export type ReceivableEventSource = "user" | "suggest_confirmed";

export type ReceivableLifecycle =
  | "open"
  | "partly_repaid"
  | "repaid"
  | "forgiven"
  | "written_off";

/** Display only. Does not change the five lifecycle states. */
export type ReceivableScheduleWhisper = "running" | "due_soon" | "overdue";

export type ReceivableLayout = "cards" | "rows";

export type ReceivableEventView = {
  id: string;
  kind: ReceivableEventKind;
  amount: number;
  currency: string;
  date: string;
  source: ReceivableEventSource;
};

export type ReceivableAccountView = {
  planKind: ReceivablePlanKind;
  instalment: number | null;
  firstDue: string | null;
  dueDate: string | null;
  /** Percent per year. A term only. It does not accrue. */
  interestRatePa: number | null;
  closedReason: ReceivableClosedReason | null;
  closedAt: string | null;
  paidOut: number;
  principalReceived: number;
  interestReceived: number;
  forgiven: number;
  writtenOff: number;
  /** Native currency. Never negative. */
  openBalance: number;
  /** Portfolio base. Null when the rate is missing and the balance is not zero. */
  openBalanceBase: number | null;
  fxMissing: boolean;
  lifecycle: ReceivableLifecycle;
  schedule: ReceivableScheduleWhisper | null;
  /** Principal received / paid out. Forgiven is not paid. */
  paidShare: number;
  events: ReceivableEventView[];
};

export function isReceivableAccountType(
  accountType: string | null | undefined,
): boolean {
  return accountType === "receivable";
}
