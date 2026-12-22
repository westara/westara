"use client";

import { LocaleDateInput } from "@/components/ui/german-date-input";
import type { BudgetBulkT } from "@/lib/captain/budget/budget-bulk-delete-copy-shared";
import {
  type BudgetBulkDateRange,
  budgetBulkDateRangeIsActive,
} from "@/lib/captain/budget/budget-bulk-delete-shared";

const DATE_INPUT_CLASS =
  "h-9 w-full min-w-0 rounded-lg border border-border/60 bg-muted/20 px-2 text-sm";

/** From / to booking date. Narrows the list, and with it what can be selected. */
export function BudgetBulkDateRangeFields({
  t,
  value,
  onChange,
}: {
  t: BudgetBulkT;
  value: BudgetBulkDateRange;
  onChange: (next: BudgetBulkDateRange) => void;
}) {
  const active = budgetBulkDateRangeIsActive(value);
  return (
    <fieldset
      aria-label={t("dateRangeAria")}
      className="m-0 flex min-w-0 flex-wrap items-center gap-2 border-0 p-0"
    >
      <span className="captain-type-meta text-muted-foreground">
        {t("dateFrom")}
      </span>
      <LocaleDateInput
        value={value.from}
        onChange={(from) => onChange({ ...value, from })}
        aria-label={t("dateFromAria")}
        className={DATE_INPUT_CLASS}
        wrapperClassName="w-[9.5rem]"
      />
      <span className="captain-type-meta text-muted-foreground">
        {t("dateTo")}
      </span>
      <LocaleDateInput
        value={value.to}
        onChange={(to) => onChange({ ...value, to })}
        aria-label={t("dateToAria")}
        className={DATE_INPUT_CLASS}
        wrapperClassName="w-[9.5rem]"
      />
      {active ? (
        <button
          type="button"
          className="captain-type-meta rounded px-1 text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--captain-gold)]/40"
          onClick={() => onChange({ from: "", to: "" })}
        >
          {t("dateClear")}
        </button>
      ) : null}
    </fieldset>
  );
}
