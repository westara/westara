"use client";

import { useCallback, useRef } from "react";
import { BookingMerchantMark } from "@/components/captain/budget/booking-merchant-mark";
import { BudgetImportSourceCell } from "@/components/captain/budget/budget-import-source-cell";
import { BudgetInboxCategoryCellView } from "@/components/captain/budget/budget-inbox-category-cell";
import {
  BudgetRowCategoryPicker,
  budgetRowTakesCategory,
} from "@/components/captain/budget/budget-row-category-picker";
import { BudgetRowSettledCategory } from "@/components/captain/budget/budget-row-settled-category";
import { BudgetContractSuggestedBadge } from "@/components/captain/contracts/budget-contract-suggested-badge";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetRowCategory } from "@/hooks/use-budget-row-category";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { usePointerAxisGesture } from "@/hooks/use-pointer-axis-gesture";
import { bookingPurposeSummary } from "@/lib/captain/budget/booking-bank-details-shared";
import { isUncategorizedBudgetCategory } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetImportSourceDisplay } from "@/lib/captain/budget/budget-import-source-display-shared";
import {
  budgetInboxPayeeDisplay,
  formatBudgetInboxDayMeta,
} from "@/lib/captain/budget/budget-inbox-payee-display-shared";
import {
  budgetInboxCategoryCellFromRow,
  budgetSplitCategorizeIsNoOp,
} from "@/lib/captain/budget/budget-split-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { BUDGET_INBOX_MOBILE_SECONDARY_INDENT_CLASS } from "@/lib/captain/budget/budget-ui-shared";
import { resolveDirectionalCommit } from "@/lib/captain/core/gesture-physics-shared";
import { captainHapticTap } from "@/lib/captain/core/haptic-shared";
import { cn } from "@/lib/utils";

const SWIPE_THRESHOLD_PX = 72;
const SWIPE_MAX_PX = 112;

type BudgetInboxSwipeLeftAction = {
  label: string;
  onCommit: (row: BudgetTransactionRow) => void;
};

type BudgetTransactionRowMobileProps = {
  row: BudgetTransactionRow;
  /** Pre-built Account column lines (account · note). */
  importSource?: BudgetImportSourceDisplay | null;
  suggested?: boolean;
  onEdit: (row: BudgetTransactionRow) => void;
  onCategorize: (row: BudgetTransactionRow) => void;
  /** Left-swipe: mark/open contract. Never delete (that stays on the edit sheet). */
  swipeLeft?: BudgetInboxSwipeLeftAction | null;
  /** The list shows the day as a heading, so the row leaves it out. */
  hideDay?: boolean;
  /** Offers the category under a booking that has none yet. */
  rowCategory?: BudgetRowCategory | null;
  /** Just got its category and waits for the list to reopen. */
  settled?: boolean;
};

/**
 * Mobile Actuals row — Empfänger + amount first, category under the name,
 * day under the amount. Swipe right to categorize, left to mark/open a
 * contract; tap opens edit.
 */
export function BudgetTransactionRowMobile({
  row,
  importSource = null,
  suggested = false,
  onEdit,
  onCategorize,
  swipeLeft = null,
  hideDay = false,
  rowCategory = null,
  settled = false,
}: BudgetTransactionRowMobileProps) {
  const budgetCopy = useBudgetCopy();
  const { flowActual, formatLocale } = useFormatBaseMoney();
  const { categoryLabel } = budgetCopy;
  const inbox = budgetCopy.inbox;
  const categoryCell = budgetInboxCategoryCellFromRow(row);
  const displayCategory =
    categoryCell.kind === "whisper"
      ? inbox.partsWhisper(categoryCell.partCount)
      : categoryLabel(categoryCell.category);
  const asksCategory =
    rowCategory != null &&
    budgetRowTakesCategory(row) &&
    (settled || isUncategorizedBudgetCategory(row.category));
  const categorizeNoOp = budgetSplitCategorizeIsNoOp(row);
  const payee = budgetInboxPayeeDisplay(row.payee, {
    imported: Boolean(row.importHash?.trim()),
    bankPayee: row.bankPayee,
  });
  const purpose = bookingPurposeSummary(payee.memo);
  const payeeTitle = payee.title || row.payee?.trim() || "";
  const dayMeta = formatBudgetInboxDayMeta(row.date, formatLocale);
  const isIncome = row.flow === "income";
  const showImportSource = importSource != null && !importSource.empty;
  const headline = payeeTitle || displayCategory;
  const amountLabel = flowActual(row.amount, row.flow);
  const editAriaName = [headline, displayCategory, amountLabel]
    .filter(
      (part, index, parts) => Boolean(part) && parts.indexOf(part) === index,
    )
    .join(", ");

  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const getBounds = useCallback(
    () => ({
      min: swipeLeft ? -SWIPE_MAX_PX : 0,
      max: SWIPE_MAX_PX,
      dimension: SWIPE_MAX_PX,
    }),
    [swipeLeft],
  );
  const resolveRelease = useCallback(
    (position: number, velocity: number) => {
      const commit = resolveDirectionalCommit({
        position,
        velocity,
        threshold: SWIPE_THRESHOLD_PX,
      });
      if (commit === "positive") {
        captainHapticTap();
        onCategorize(row);
      } else if (commit === "negative" && swipeLeft) {
        captainHapticTap();
        swipeLeft.onCommit(row);
      }
      return { to: 0 };
    },
    [onCategorize, row, swipeLeft],
  );

  const swipe = usePointerAxisGesture({
    axis: "x",
    targetRef: trackRef,
    varHostRef: rootRef,
    getBounds,
    resolveRelease,
  });

  return (
    <div ref={rootRef} className="budget-inbox-swipe relative overflow-hidden">
      <div
        className="budget-inbox-swipe__rail budget-inbox-swipe__rail--pos pointer-events-none absolute inset-y-0 left-0 flex w-28 items-center justify-start bg-[var(--captain-gold)]/[0.08] pl-4"
        aria-hidden
      >
        <span className="captain-type-meta font-medium tracking-wide text-[var(--captain-gold)]">
          {categorizeNoOp
            ? budgetCopy.miniSheet.splitAction
            : inbox.swipeCategorize}
        </span>
      </div>
      {swipeLeft ? (
        <div
          className="budget-inbox-swipe__rail budget-inbox-swipe__rail--neg pointer-events-none absolute inset-y-0 right-0 flex w-28 items-center justify-end bg-muted/35 pr-4"
          aria-hidden
        >
          <span className="captain-type-meta font-medium tracking-wide text-foreground">
            {swipeLeft.label}
          </span>
        </div>
      ) : null}

      <div
        className={cn(
          "pointer-events-none absolute bottom-2 left-0 top-2 w-[2px] rounded-full",
          isIncome
            ? "bg-[var(--captain-gold)]/40"
            : "bg-[var(--captain-crimson)]/30",
        )}
        aria-hidden
      />

      <div
        ref={trackRef}
        className="budget-inbox-swipe__track relative z-10 flex w-full min-h-[52px] items-start touch-pan-y motion-reduce:!transition-none"
        onPointerDown={swipe.onPointerDown}
        onPointerMove={swipe.onPointerMove}
        onPointerUp={swipe.onPointerUp}
        onPointerCancel={swipe.onPointerCancel}
        onClickCapture={swipe.onClickCapture}
      >
        <Tooltip trackCursorAxis="x" disableHoverablePopup>
          <TooltipTrigger
            render={
              <button
                type="button"
                className={cn(
                  "flex min-w-0 flex-1 items-start gap-3 py-4 pl-3.5 pr-2 text-left",
                  "captain-touch captain-focus-ring",
                  "hover:bg-muted/15 active:bg-muted/25",
                  "motion-reduce:transition-none",
                  settled && "opacity-55",
                )}
                onClick={() => onEdit(row)}
                aria-label={inbox.editRowAria(editAriaName)}
              />
            }
          >
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-3">
                {categoryCell.kind === "category" ? (
                  <BookingMerchantMark
                    payee={row.payee}
                    bankPayee={row.bankPayee}
                    category={row.category}
                    flow={row.flow}
                    partCount={categoryCell.partCount}
                    partsLabel={
                      categoryCell.partCount != null
                        ? inbox.partsWhisper(categoryCell.partCount)
                        : undefined
                    }
                    fallback="tile"
                  />
                ) : null}
                <p className="min-w-0 truncate text-base font-semibold leading-snug text-foreground">
                  {headline}
                </p>
                {suggested ? <BudgetContractSuggestedBadge /> : null}
              </div>

              {payeeTitle && displayCategory && !asksCategory ? (
                <p
                  className={cn(
                    "mt-0.5 flex min-w-0 flex-wrap items-center gap-2 text-base font-semibold leading-snug text-foreground",
                    BUDGET_INBOX_MOBILE_SECONDARY_INDENT_CLASS,
                  )}
                >
                  {categoryCell.kind === "whisper" ? (
                    <BudgetInboxCategoryCellView
                      cell={categoryCell}
                      categoryLabel={categoryLabel}
                      partsWhisper={inbox.partsWhisper}
                    />
                  ) : (
                    <span className="min-w-0 truncate">{displayCategory}</span>
                  )}
                </p>
              ) : null}

              {purpose ? (
                <p
                  className={cn(
                    "captain-type-meta mt-0.5 line-clamp-2 min-w-0 break-words text-muted-foreground",
                    BUDGET_INBOX_MOBILE_SECONDARY_INDENT_CLASS,
                  )}
                  translate="no"
                >
                  {purpose}
                </p>
              ) : null}

              {showImportSource ? (
                <BudgetImportSourceCell
                  display={importSource}
                  compact
                  className={cn(
                    "mt-0.5",
                    BUDGET_INBOX_MOBILE_SECONDARY_INDENT_CLASS,
                  )}
                />
              ) : null}
            </div>

            <span className="mt-0.5 flex shrink-0 flex-col items-end">
              <span
                className={cn(
                  "font-mono text-base font-semibold tabular-nums tracking-tight",
                  isIncome
                    ? "text-[var(--captain-gold)]"
                    : "text-[var(--captain-crimson)]",
                )}
              >
                <FormattedAmount text={flowActual(row.amount, row.flow)} />
              </span>
              {dayMeta && !hideDay ? (
                <time
                  className="captain-type-meta mt-0.5 font-mono font-normal tabular-nums text-muted-foreground/55"
                  dateTime={row.date}
                >
                  {dayMeta}
                </time>
              ) : null}
            </span>
          </TooltipTrigger>
          <TooltipContent
            variant="panel"
            className="px-2.5 py-1 font-normal text-muted-foreground shadow-none"
          >
            {inbox.recategorizeHint}
          </TooltipContent>
        </Tooltip>
      </div>
      {asksCategory ? (
        <div className="relative z-10 bg-background pb-3.5 pl-3.5 pr-2">
          <div className={BUDGET_INBOX_MOBILE_SECONDARY_INDENT_CLASS}>
            {settled ? (
              <BudgetRowSettledCategory row={row} rowCategory={rowCategory} />
            ) : (
              <BudgetRowCategoryPicker row={row} rowCategory={rowCategory} />
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
