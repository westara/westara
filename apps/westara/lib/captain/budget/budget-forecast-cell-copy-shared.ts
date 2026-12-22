/** Client-safe forecast cell tooltip copy — wired from useBudgetCopy. */

import type {
  BudgetEntryKind,
  BudgetFlow,
  BudgetRecurrence,
} from "@/lib/captain/budget/budget-categories-shared";
import { formatMonthShort } from "@/lib/captain/core/formatters";
import { formatMessage } from "@/lib/i18n/message-format";

export type BudgetForecastCellCopy = {
  periodLabel: (year: number, month: number) => string;
  monthShort: (month: number) => string;
  entryKindLabel: (kind: BudgetEntryKind, flow?: BudgetFlow) => string;
  recurrenceLabel: (recurrence: BudgetRecurrence) => string;
  categoryLabel: (category: string) => string;
  categoryHint: (category: string) => string | undefined;
  amountLabel: (flow: BudgetFlow) => string;
  spreadAnchor: (month: string) => string;
  spreadFrom: (month: string) => string;
  formatUpdatedAt: (iso: string | null | undefined) => string | null;
  clickToEdit: string;
  clickToAdd: string;
  clickToAddForMonth: string;
  clickToEditLine: string;
  nothingPlannedForMonth: string;
  noChargeThisMonth: (schedule: string) => string;
  ariaNothingPlanned: string;
  ariaHasNotes: string;
};

type ForecastCellCopyMessages = {
  periodLabel: string;
  spreadAnchor: string;
  spreadFrom: string;
  updated: string;
  clickToEdit: string;
  clickToAdd: string;
  clickToAddForMonth: string;
  clickToEditLine: string;
  nothingPlannedForMonth: string;
  noChargeThisMonth: string;
  ariaNothingPlanned: string;
  ariaHasNotes: string;
};

export function createBudgetForecastCellCopy(args: {
  messages: ForecastCellCopyMessages;
  formatLocale: string;
  entryKindLabel: (kind: BudgetEntryKind, flow?: BudgetFlow) => string;
  recurrenceLabel: (recurrence: BudgetRecurrence) => string;
  categoryLabel: (category: string) => string;
  categoryHint: (category: string) => string | undefined;
  plannedAmountLabel: string;
  expectedAmountLabel: string;
}): BudgetForecastCellCopy {
  const {
    messages,
    formatLocale,
    entryKindLabel,
    recurrenceLabel,
    categoryLabel,
    categoryHint,
    plannedAmountLabel,
    expectedAmountLabel,
  } = args;

  const monthShort = (month: number) => formatMonthShort(month, formatLocale);

  return {
    periodLabel: (year, month) =>
      formatMessage(messages.periodLabel, {
        month: monthShort(month),
        year: String(year),
      }),
    monthShort,
    entryKindLabel,
    recurrenceLabel,
    categoryLabel,
    categoryHint,
    amountLabel: (flow) =>
      flow === "income" ? expectedAmountLabel : plannedAmountLabel,
    spreadAnchor: (month) => formatMessage(messages.spreadAnchor, { month }),
    spreadFrom: (month) => formatMessage(messages.spreadFrom, { month }),
    formatUpdatedAt: (iso) => {
      if (!iso) return null;
      const parsed = Date.parse(iso);
      if (!Number.isFinite(parsed)) return null;
      const date = new Intl.DateTimeFormat(formatLocale, {
        day: "numeric",
        month: "short",
      }).format(parsed);
      return formatMessage(messages.updated, { date });
    },
    clickToEdit: messages.clickToEdit,
    clickToAdd: messages.clickToAdd,
    clickToAddForMonth: messages.clickToAddForMonth,
    clickToEditLine: messages.clickToEditLine,
    nothingPlannedForMonth: messages.nothingPlannedForMonth,
    noChargeThisMonth: (schedule) =>
      formatMessage(messages.noChargeThisMonth, { schedule }),
    ariaNothingPlanned: messages.ariaNothingPlanned,
    ariaHasNotes: messages.ariaHasNotes,
  };
}
