import {
  buildReceivableAccountView,
  type ReceivableBookTerms,
} from "@/lib/captain/receivables/receivable-balance-shared";
import type {
  ReceivableAccountView,
  ReceivableEventKind,
  ReceivableEventSource,
  ReceivableEventView,
} from "@/lib/captain/receivables/receivable-types-shared";
import { isReceivableAccountType } from "@/lib/captain/receivables/receivable-types-shared";

export type ReceivableStoredEvent = {
  id: string;
  accountId: string;
  kind: string;
  amount: string | number;
  currency: string;
  date: string;
  source: string;
};

export type ReceivableStoredTerms = {
  accountId: string;
  planKind: string;
  instalment: string | number | null;
  firstDue: string | null;
  dueDate: string | null;
  interestRatePa: string | number | null;
  closedReason: string | null;
  closedAt: Date | string | null;
};

export type ReceivableStoredBook = {
  terms: ReceivableBookTerms | null;
  events: ReceivableEventView[];
};

const EVENT_KINDS = new Set<ReceivableEventKind>([
  "payout",
  "repayment",
  "interest",
  "forgiveness",
  "write_off",
  "adjustment",
]);

function finiteNumber(
  value: string | number | null | undefined,
): number | null {
  if (value == null || value === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function eventKind(value: string): ReceivableEventKind | null {
  return EVENT_KINDS.has(value as ReceivableEventKind)
    ? (value as ReceivableEventKind)
    : null;
}

function eventSource(value: string): ReceivableEventSource {
  return value === "suggest_confirmed" ? "suggest_confirmed" : "user";
}

export function receivableBookFromStored(input: {
  terms: ReceivableStoredTerms | null;
  events: readonly ReceivableStoredEvent[];
}): ReceivableStoredBook {
  const events: ReceivableEventView[] = [];
  for (const event of input.events) {
    const kind = eventKind(event.kind);
    const amount = finiteNumber(event.amount);
    if (!kind || amount == null) continue;
    events.push({
      id: event.id,
      kind,
      amount,
      currency: event.currency.trim().toUpperCase(),
      date: event.date,
      source: eventSource(event.source),
    });
  }
  const terms = input.terms;
  return {
    terms: terms
      ? {
          planKind: terms.planKind,
          instalment: finiteNumber(terms.instalment),
          firstDue: terms.firstDue,
          dueDate: terms.dueDate,
          interestRatePa: finiteNumber(terms.interestRatePa),
          closedReason: terms.closedReason,
          closedAt:
            terms.closedAt instanceof Date
              ? terms.closedAt.toISOString()
              : terms.closedAt,
        }
      : null,
    events,
  };
}

export function projectReceivableView(input: {
  book: ReceivableStoredBook | null;
  currency: string;
  baseCurrency: string;
  rates: ReadonlyMap<string, number>;
  today: string;
}): ReceivableAccountView {
  return buildReceivableAccountView({
    terms: input.book?.terms ?? null,
    events: input.book?.events ?? [],
    currency: input.currency,
    baseCurrency: input.baseCurrency,
    rates: input.rates,
    today: input.today,
  });
}

export function withReceivableSettingsValue<
  T extends {
    accountType: string;
    includeInTotal?: boolean;
    totalValue: number;
  },
>(
  row: T,
  view: ReceivableAccountView | null,
): T & {
  receivable?: ReceivableAccountView | null;
  receivableFxMissing?: boolean;
} {
  if (!isReceivableAccountType(row.accountType) || !view) return row;
  const openBalanceBase = view.openBalanceBase;
  const counted =
    row.includeInTotal !== false && !view.fxMissing && openBalanceBase != null;
  return {
    ...row,
    totalValue: counted ? openBalanceBase : 0,
    receivable: view,
    receivableFxMissing: view.fxMissing,
  };
}
