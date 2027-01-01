"use client";

import { useTranslations } from "next-intl";
import { useId, useMemo, useState } from "react";

import {
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { BudgetWritableCategoryField } from "@/components/captain/budget/budget-writable-category-field";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { CashFormSheet } from "@/components/captain/cash/cash-form-sheet";
import { formatCashSigned } from "@/components/captain/cash/cash-wallet-face";
import { moneyCurrencySymbol } from "@/components/captain/money-amount-field";
import { Button } from "@/components/ui/button";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { Label } from "@/components/ui/label";
import { useBaseCurrency } from "@/hooks/use-base-currency";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { CaptainFetchError } from "@/lib/api/captain-fetch-shared";
import { BUDGET_BOOKING_NOTE_MAX_LEN } from "@/lib/captain/budget/budget-booking-note-shared";
import { cashSpendAmountAllowed } from "@/lib/captain/budget/budget-cash-spend-shared";
import {
  cashSplitCategoryOptions,
  cashSplitDefaultCategory,
} from "@/lib/captain/budget/budget-cash-split-s3-shared";
import { spendCashClient } from "@/lib/captain/budget/budget-cash-wallet-client-shared";
import { BUDGET_ACTUALS_CATEGORY_ICON_STYLE } from "@/lib/captain/budget/budget-category-icons-shared";
import {
  formatBudgetMoneyInput,
  parseBudgetMoneyInput,
} from "@/lib/captain/budget/budget-money-input-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

type CashSpendSheetProps = {
  /** Euros still in the tin. Typing more is refused. */
  stand: number;
  person: string | null;
  recentCategories: readonly string[];
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void> | void;
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * One Ausgabe. Same amount, category, and remainder as Aufteilen.
 * The stand is the ceiling. No receipt step.
 */
export function CashSpendSheet({
  stand,
  person,
  recentCategories,
  onOpenChange,
  onSaved,
}: CashSpendSheetProps) {
  const t = useTranslations("cash");
  const budgetCopy = useBudgetCopy();
  const mini = budgetCopy.miniSheet;
  const { money } = useFormatBaseMoney();
  const currencyCode = useBaseCurrency();
  const currencySymbol = moneyCurrencySymbol(currencyCode);
  const uid = useId();
  const [raw, setRaw] = useState("");
  const [category, setCategory] = useState(() =>
    cashSplitDefaultCategory(
      recentCategories,
      cashSplitCategoryOptions(recentCategories),
    ),
  );
  const [date, setDate] = useState(todayIso);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const categoryOptions = useMemo(
    () => cashSplitCategoryOptions(recentCategories, [category]),
    [recentCategories, category],
  );
  const suggestionValue = cashSplitDefaultCategory(
    recentCategories,
    categoryOptions,
  );
  const parsed = parseBudgetMoneyInput(raw);
  const fullCents = Math.round(stand * 100);
  const alreadyFull =
    parsed != null && fullCents > 0 && Math.round(parsed * 100) === fullCents;
  const tooMuch =
    parsed != null && !cashSpendAmountAllowed(parsed, stand) && parsed > stand;
  const remaining =
    parsed != null && parsed > 0
      ? Math.round((stand - parsed) * 100) / 100
      : stand;
  const canFinish =
    parsed != null &&
    parsed > 0 &&
    !tooMuch &&
    category.trim().length > 0 &&
    !saving;

  const save = async () => {
    const amount = parseBudgetMoneyInput(raw);
    if (amount == null || amount <= 0 || !canFinish) return;
    setSaving(true);
    try {
      await spendCashClient(
        { amount, category, date, notes: notes.trim() || null },
        person,
      );
      toast.success(t("toast.saved"));
      onOpenChange(false);
      await onSaved();
    } catch (error) {
      const code = error instanceof CaptainFetchError ? error.code : undefined;
      if (code === "CASH_SPEND_OVER_BALANCE") {
        toast.error(t("validation.overBalance"));
      } else if (code === "CASH_SPEND_EMPTY") {
        toast.error(t("validation.empty"));
      } else if (code === "CASH_WALLET_OWN_ONLY") {
        toast.error(t("toast.walletOwnOnly"));
      } else {
        toast.error(t("toast.error"));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <CashFormSheet
      open
      onOpenChange={onOpenChange}
      aria-label={t("page.expense")}
      closeLabel={t("aria.closeSheet")}
      data-cash-spend-sheet
    >
      <BudgetSheetHeader
        title={t("page.expense")}
        subtitle={
          <span className="tabular-nums">
            {t("sheet.standLine", { amount: money(stand) })}
          </span>
        }
      />
      <BudgetSheetBody>
        {/* North Star: Hero Amount + Alles pill + Grouped Card (Phone) / Hairline Rows (Desktop). */}
        <div className="budget-form-stack space-y-4">
          <div className="flex flex-col items-center gap-2 pt-1 pb-0.5">
            <label
              htmlFor={`${uid}-amount`}
              className="inline-flex cursor-text items-baseline justify-center gap-1.5 border-b border-transparent pb-0.5 transition-colors focus-within:border-[var(--captain-gold)]/55"
            >
              <span
                aria-hidden
                className="font-mono text-2xl font-medium text-muted-foreground/70"
              >
                −
              </span>
              <input
                id={`${uid}-amount`}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                aria-label={`${mini.amountLabel} · ${currencyCode}`}
                aria-invalid={tooMuch}
                value={raw}
                placeholder="0,00"
                onChange={(event) => setRaw(event.target.value)}
                className="w-44 bg-transparent text-center font-mono text-3xl font-semibold tracking-tight text-foreground placeholder:text-placeholder outline-none sm:text-4xl"
              />
              <span
                aria-hidden
                className="font-mono text-xl font-medium text-muted-foreground/70 sm:text-2xl"
              >
                {currencySymbol}
              </span>
            </label>
            {alreadyFull || stand <= 0 ? null : (
              <button
                type="button"
                aria-label={t("sheet.fillAllAria", { amount: money(stand) })}
                onClick={() => setRaw(formatBudgetMoneyInput(stand))}
                className="captain-touch captain-focus-ring rounded-full border border-border/60 bg-muted/30 px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-border hover:text-foreground"
              >
                {t("sheet.fillAll")}
              </button>
            )}
          </div>

          <div className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/70 bg-card/70 md:rounded-none md:border-x-0 md:border-t md:border-b-0 md:bg-transparent">
            <div className="px-4 py-2.5 md:px-0 md:py-3">
              <BudgetWritableCategoryField
                id={`${uid}-category`}
                fieldClassName="budget-form-field min-w-0"
                label={mini.categoryLabel}
                ariaLabel={mini.categoryLabel}
                className="budget-form-select captain-touch h-11 w-full"
                category={category}
                onCategoryChange={setCategory}
                options={categoryOptions}
                copy={budgetCopy}
                flow="expense"
                iconStyle={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
                hint={budgetCopy.categoryHint(category)}
                suggestionValue={suggestionValue}
              />
            </div>

            <div className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 md:px-0">
              <Label
                htmlFor={`${uid}-date`}
                className="shrink-0 text-xs font-medium text-muted-foreground"
              >
                {t("page.date")}
              </Label>
              <LocaleDateInput
                id={`${uid}-date`}
                value={date}
                onChange={setDate}
                wrapperClassName="w-[10.5rem] shrink-0"
                className="budget-form-input budget-form-date h-9 w-full py-0 font-mono text-sm"
              />
            </div>

            <div className="px-4 py-2 md:px-0">
              <label
                htmlFor={`${uid}-note`}
                className="flex min-h-10 items-center justify-between gap-3"
              >
                <span className="shrink-0 text-xs font-medium text-muted-foreground">
                  {t("page.note")}
                </span>
                <input
                  id={`${uid}-note`}
                  type="text"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder={mini.bookingNotePlaceholder}
                  enterKeyHint="done"
                  maxLength={BUDGET_BOOKING_NOTE_MAX_LEN}
                  className="h-9 min-w-0 flex-1 rounded-lg border border-border/50 bg-muted/25 px-2.5 text-left text-sm text-foreground placeholder:text-placeholder transition-colors hover:border-border focus-visible:border-[var(--captain-gold)]/60 focus-visible:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/20"
                />
              </label>
            </div>
          </div>
        </div>
      </BudgetSheetBody>
      <BudgetSheetFooter className="gap-3">
        <div
          className="flex flex-col gap-1"
          aria-live="polite"
          data-cash-remaining
        >
          <span
            className={cn(
              "text-base font-semibold sm:text-sm",
              tooMuch ? "text-[var(--captain-crimson)]" : "text-foreground",
            )}
          >
            <FormattedNumericText
              text={t("split.remaining", {
                amount: formatCashSigned(remaining, money),
              })}
              zero="figure"
            />
          </span>
          <span className="captain-type-meta text-muted-foreground">
            {t("split.restStays")}
          </span>
          {tooMuch ? (
            <p role="alert" className="text-sm text-[var(--captain-crimson)]">
              {t("validation.overBalance")}
            </p>
          ) : null}
        </div>
        <CaptainDecisionRow>
          <Button
            type="button"
            variant="outline"
            className="captain-touch min-h-11"
            onClick={() => onOpenChange(false)}
          >
            {t("actions.cancel")}
          </Button>
          <Button
            type="button"
            variant="gold"
            className="captain-touch min-h-11"
            onClick={() => void save()}
            disabled={!canFinish}
          >
            {t("actions.done")}
          </Button>
        </CaptainDecisionRow>
      </BudgetSheetFooter>
    </CashFormSheet>
  );
}
