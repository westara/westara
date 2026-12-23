"use client";

import { useTranslations } from "next-intl";

import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { Button } from "@/components/ui/button";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { HouseholdContractRow } from "@/lib/captain/contracts/contracts-shared";
import {
  formatDateDayLongMonth,
  formatMoney,
} from "@/lib/captain/core/formatters";

/**
 * One found payment: the bookings Westara saw, and the two answers the card
 * itself has no room for. Saying yes stays with the card's one button.
 */
export function BridgeFoundContractSheet({
  open,
  row,
  name,
  amountsHidden,
  busy,
  onOpenChange,
  onReject,
  onEdit,
}: {
  open: boolean;
  row: HouseholdContractRow;
  name: string;
  amountsHidden: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onReject: () => void;
  onEdit: () => void;
}) {
  const t = useTranslations("pages.budgetContracts");
  const formatLocale = useFormatLocale();
  const money = (value: number) =>
    formatMoney(value, row.currency, true, formatLocale);
  const bookings = row.evidenceBookings;
  return (
    <BudgetSheet open={open} onOpenChange={onOpenChange} dismiss="drag" fit>
      <BudgetSheetHeader
        title={name}
        subtitle={
          row.lastAmount != null
            ? t("found.every", {
                cadence: row.cadence,
                amount: amountsHidden ? "••••" : money(row.lastAmount),
              })
            : t(`cadences.${row.cadence}`)
        }
      />
      <BudgetSheetBody>
        {bookings.length > 1 ? (
          <p className="text-[0.9375rem] text-pretty text-muted-foreground">
            {t("found.evidence", {
              cadence: row.cadence,
              count: bookings.length,
            })}
          </p>
        ) : null}
        {bookings.length > 0 ? (
          <ul
            className="list-none divide-y divide-border/40 rounded-xl border border-border/60"
            aria-label={t("evidence")}
          >
            {bookings.map((booking) => (
              <li
                key={booking.id}
                className="flex items-center justify-between gap-4 px-4 py-3 text-[0.9375rem] text-muted-foreground"
              >
                {formatDateDayLongMonth(booking.date, formatLocale)}
                <span className="font-mono text-base font-medium text-foreground tabular-nums">
                  {amountsHidden ? (
                    <BridgePrivacyDots />
                  ) : (
                    <FormattedAmount text={money(Math.abs(booking.amount))} />
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="text-[0.9375rem] text-pretty text-muted-foreground">
          {t("found.rejectHint", { name })}
        </p>
      </BudgetSheetBody>
      <BudgetSheetFooter>
        <Button
          type="button"
          variant="outline"
          className="captain-touch h-11 w-full"
          disabled={busy}
          onClick={onReject}
        >
          {t("found.reject")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="captain-touch h-11 w-full text-muted-foreground"
          disabled={busy}
          onClick={onEdit}
        >
          {t("found.edit")}
        </Button>
      </BudgetSheetFooter>
    </BudgetSheet>
  );
}
