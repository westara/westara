"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  CASH_SPLIT_PRESETS,
  type CashOpenWithdrawal,
  cashSplitOpenAfter,
  cashSplitValidation,
} from "@/lib/captain/budget/budget-cash-wallet-shared";
import { CASH_WITHDRAWAL_SPENDING_CATEGORY } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  BUDGET_EXPENSE_CATEGORY_OPTIONS,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  formatBudgetMoneyInput,
  parseBudgetMoneyInput,
} from "@/lib/captain/budget/budget-money-input-shared";
import { splitBudgetTransactionClient } from "@/lib/captain/budget/budget-split-client-shared";
import { formatDateDayMonth } from "@/lib/captain/core/formatters";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

type SavedPart = { amount: number; category: string; notes: string | null };

type BridgeCashSplitSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  withdrawals: readonly CashOpenWithdrawal[];
  /** Top categories from the captain's own past splits. */
  suggestions: readonly string[];
  person: string | null;
  onSaved: () => Promise<void> | void;
};

function chipCategories(suggestions: readonly string[]): string[] {
  const variable = BUDGET_EXPENSE_CATEGORY_OPTIONS.filter(
    (option) => option.defaultKind === "variable",
  ).map((option) => option.value);
  return [...new Set([...suggestions, ...variable])].filter(
    (category) => category !== BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  );
}

/** Visual viewport height so the footer stays above the iOS keyboard. */
function useVisualViewportHeight(): number | null {
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    const vv = typeof window === "undefined" ? null : window.visualViewport;
    if (!vv) return;
    const update = () => setHeight(vv.height);
    vv.addEventListener("resize", update);
    return () => vv.removeEventListener("resize", update);
  }, []);
  return height;
}

/**
 * Quick split on the phone: amount is the hero, rest stays in the wallet.
 * Key it by the withdrawal id so the draft resets per slip.
 */
export function BridgeCashSplitSheet({
  open,
  onOpenChange,
  withdrawals,
  suggestions,
  person,
  onSaved,
}: BridgeCashSplitSheetProps) {
  const t = useTranslations("cash");
  const budgetCopy = useBudgetCopy();
  const { money } = useFormatBaseMoney();
  const formatLocale = useFormatLocale();
  const viewportHeight = useVisualViewportHeight();
  const categories = useMemo(() => chipCategories(suggestions), [suggestions]);
  const current = withdrawals[0];
  const [parts, setParts] = useState<SavedPart[]>([]);
  const [raw, setRaw] = useState("");
  const [category, setCategory] = useState(
    categories[0] ?? CASH_WITHDRAWAL_SPENDING_CATEGORY,
  );
  const [notes, setNotes] = useState("");
  const [showMore, setShowMore] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!current) return null;
  const amount = parseBudgetMoneyInput(raw);
  const openBefore = cashSplitOpenAfter(
    current.amount,
    parts.map((part) => part.amount),
  );
  const openAfter = cashSplitOpenAfter(openBefore, [amount ?? 0]);
  const issue = raw.trim() ? cashSplitValidation(amount, openBefore) : null;
  const canUseCurrent = cashSplitValidation(amount, openBefore) == null;
  const date = formatDateDayMonth(current.date, formatLocale);

  const takeCurrent = (): SavedPart[] =>
    canUseCurrent && amount != null
      ? [...parts, { amount, category, notes: notes.trim() || null }]
      : parts;

  const addAnother = () => {
    if (!canUseCurrent) return;
    setParts(takeCurrent());
    setRaw("");
    setNotes("");
  };

  const save = async () => {
    const all = takeCurrent();
    if (all.length === 0) {
      toast.error(t("validation.empty"));
      return;
    }
    setSaving(true);
    const pending = toast.loading(t("toast.saving"));
    try {
      await splitBudgetTransactionClient(
        current.budgetTransactionId,
        {
          parts: all,
          remainderCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
          // Only the new lines: earlier ones stay (S0 re-split hotfix).
          mode: "append",
        },
        person,
      );
      toast.dismiss(pending);
      toast.success(withdrawals.length > 1 ? t("toast.saved") : t("card.done"));
      if (withdrawals.length <= 1) onOpenChange(false);
      await onSaved();
    } catch {
      toast.dismiss(pending);
      toast.error(t("toast.error"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="bridge-cash-split-sheet flex max-h-[92dvh] flex-col gap-0 p-0"
        style={{
          maxHeight: viewportHeight
            ? `min(${viewportHeight * 0.92}px, calc(100dvh - var(--captain-phone-panel-top, 3.75rem)))`
            : undefined,
        }}
      >
        <SheetHeader className="px-4 pt-4">
          <SheetTitle>
            {t("sheet.title", { date, payee: current.payee })}
          </SheetTitle>
          <SheetDescription className="font-mono tabular-nums">
            {money(current.amount)}
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
          <label className="flex flex-col items-center gap-1 pt-2">
            <span className="sr-only">{t("sheet.amountLabel")}</span>
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={raw}
              onChange={(event) => setRaw(event.target.value)}
              placeholder={formatBudgetMoneyInput(0)}
              aria-invalid={issue != null}
              className="w-full bg-transparent text-center font-mono text-[40px] font-semibold leading-tight tabular-nums outline-none"
            />
            <span
              className={cn(
                "text-sm tabular-nums",
                issue ? "text-destructive" : "text-muted-foreground",
              )}
              aria-live="polite"
            >
              {issue === "overOpen"
                ? t("validation.overOpen")
                : t("sheet.open", { amount: money(openAfter) })}
            </span>
          </label>

          <fieldset
            className="flex justify-center gap-2"
            aria-label={t("sheet.presetsAria")}
          >
            {CASH_SPLIT_PRESETS.map((preset) => (
              <Button
                key={preset}
                type="button"
                variant="outline"
                className="min-h-11 min-w-14 font-mono tabular-nums"
                aria-label={money(preset)}
                onClick={() => setRaw(formatBudgetMoneyInput(preset))}
              >
                {preset}
              </Button>
            ))}
          </fieldset>

          <div className="flex flex-col gap-2">
            <span className="text-xs text-muted-foreground">
              {t("sheet.recent")}
            </span>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
              {categories.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={value === category}
                  onClick={() => setCategory(value)}
                  className={cn(
                    "flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3 text-sm",
                    value === category
                      ? "border-[var(--captain-gold)] bg-muted"
                      : "border-border",
                  )}
                >
                  <BudgetCategoryTile
                    category={value}
                    tone="wash"
                    className="size-6"
                  />
                  {budgetCopy.categoryLabel(value)}
                </button>
              ))}
            </div>
          </div>

          {parts.length > 0 ? (
            <ul className="flex flex-col gap-1 text-sm">
              {parts.map((part, index) => (
                <li
                  // biome-ignore lint/suspicious/noArrayIndexKey: parts only grow; order is the identity
                  key={index}
                  className="flex justify-between text-muted-foreground"
                >
                  <span>{budgetCopy.categoryLabel(part.category)}</span>
                  <span className="font-mono tabular-nums">
                    {money(part.amount)}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}

          <button
            type="button"
            className="self-start text-sm text-muted-foreground underline-offset-4 hover:underline"
            aria-expanded={showMore}
            onClick={() => setShowMore((value) => !value)}
          >
            {showMore ? t("sheet.less") : t("sheet.more")}
          </button>
          {showMore ? (
            <input
              type="text"
              value={notes}
              maxLength={500}
              onChange={(event) => setNotes(event.target.value)}
              placeholder={t("sheet.notePlaceholder")}
              className="min-h-11 rounded-md border border-border bg-transparent px-3 text-sm"
            />
          ) : null}

          {parts.length > 0 && openAfter > 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("sheet.restInfo", { amount: money(openAfter) })}
            </p>
          ) : null}
        </div>

        <div className="shrink-0 border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <CaptainDecisionRow>
            <Button
              type="button"
              variant="outline"
              className="captain-touch min-h-11"
              onClick={addAnother}
              disabled={!canUseCurrent || saving}
            >
              {t("sheet.addAnother")}
            </Button>
            <Button
              type="button"
              variant="gold"
              className="captain-touch min-h-11"
              onClick={save}
              disabled={saving || (parts.length === 0 && !canUseCurrent)}
            >
              {t("sheet.save")}
            </Button>
          </CaptainDecisionRow>
        </div>
      </SheetContent>
    </Sheet>
  );
}
