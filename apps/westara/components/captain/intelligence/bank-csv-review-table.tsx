"use client";

import { Check, Loader2, Minus, Plus } from "lucide-react";
import { Fragment, useState } from "react";
import {
  BookingBankDetails,
  BookingBankDetailsToggle,
} from "@/components/captain/budget/booking-bank-details";
import { BudgetSaveAsRuleButton } from "@/components/captain/budget/budget-save-as-rule-button";
import { BudgetWritableCategoryField } from "@/components/captain/budget/budget-writable-category-field";
import { ExplainNumberLink } from "@/components/captain/explain-number-link";
import { BankImportRowMobile } from "@/components/captain/intelligence/bank-import-row-mobile";
import { NoBuiltInAiHint } from "@/components/captain/intelligence/no-built-in-ai-notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { BankCsvImportView } from "@/hooks/use-bank-csv-import";
import { useBudgetCategoryOptions } from "@/hooks/use-budget-category-options";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useNoBuiltInAiSource } from "@/hooks/use-no-built-in-ai-source";
import {
  type BankCsvTableFilter,
  formatBankCsvFlagLabels,
} from "@/lib/captain/ai/bank-csv-import-ui-shared";
import type {
  BankCsvImportRowMark,
  BankCsvImportRowSkipMatch,
} from "@/lib/captain/ai/bank-csv-shared";
import { BANK_CSV_REVIEW_PAGE_SIZE } from "@/lib/captain/ai/bank-csv-shared";
import { bankCsvReviewDisplay } from "@/lib/captain/ai/bank-csv-stored-text-shared";
import { budgetCategoryOptionsForPickerValues } from "@/lib/captain/budget/budget-category-picker-shared";
import { payeeMatchesAnyRuleNeedle } from "@/lib/captain/budget/budget-rules-shared";
import { parseGermanDateInput } from "@/lib/captain/core/date-input-shared";
import {
  formatDate,
  formatEur,
  formatMoney,
} from "@/lib/captain/core/formatters";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

type BankCsvReviewTableProps = {
  imp: BankCsvImportView;
  inModal: boolean;
};

function bankCsvRowSkipLabel(
  mark: BankCsvImportRowMark | undefined,
  label: (
    mark: Exclude<BankCsvImportRowMark, "save">,
    match?: { date: string; amount: string },
  ) => string,
  match?: BankCsvImportRowSkipMatch,
  currency?: string,
  formatLocale?: string,
): string | null {
  if (!mark || mark === "save") return null;
  if (match && Number.isFinite(match.amount)) {
    const normalizedDate = parseGermanDateInput(match.date) ?? match.date;
    const formattedDate =
      formatDate(normalizedDate, formatLocale) || match.date;
    const formattedAmount = formatMoney(
      Math.abs(match.amount),
      currency?.trim() || "EUR",
      true,
      formatLocale,
    );
    return label(mark, { date: formattedDate, amount: formattedAmount });
  }
  return label(mark);
}

export function BankCsvReviewTable({ imp }: BankCsvReviewTableProps) {
  const { copy, result } = imp;
  const noAiSource = useNoBuiltInAiSource();
  const budgetCopy = useBudgetCopy();
  const expenseCatalog = useBudgetCategoryOptions("expense");
  const incomeCatalog = useBudgetCategoryOptions("income");
  const [openDetails, setOpenDetails] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const toggleDetails = (id: string) =>
    setOpenDetails((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  if (!result) return null;

  const optionsFor = (flow: "income" | "expense") =>
    budgetCategoryOptionsForPickerValues(
      imp.categoriesForRow(flow),
      flow === "income" ? incomeCatalog : expenseCatalog,
    );

  const emptyMessage =
    imp.tableFilter === "all"
      ? copy.table.emptyAll
      : imp.tableFilter === "flagged"
        ? copy.table.emptyFlagged
        : copy.table.emptyFiltered(imp.tableFilter);
  const flaggedFilterOn = imp.tableFilter === "flagged";
  const hasUncategorizedRows = imp.visibleRows.some(
    (row) => !row.category || row.category === "other",
  );

  return (
    <>
      {imp.importTruncated ? (
        <p
          className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:text-amber-300"
          role="status"
        >
          {copy.truncationBanner(
            imp.importTruncated.total,
            imp.importTruncated.kept,
          )}
        </p>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedControl<BankCsvTableFilter>
          className={cn(
            "captain-segmented--calm captain-segmented--import-filter",
            imp.isMobile ? "w-full max-w-none" : "max-w-md",
          )}
          options={imp.tableFilterOptions}
          value={imp.tableFilter}
          onChange={imp.setTableFilter}
          aria-label={copy.filterAria}
        />
        <div className="flex flex-wrap items-center justify-end gap-2 captain-type-meta text-muted-foreground">
          {imp.loading ? (
            <span
              className="inline-flex items-center gap-1.5"
              role="status"
              aria-live="polite"
            >
              <Loader2
                className="size-3.5 animate-spin text-[var(--captain-gold)]"
                aria-hidden
              />
              {imp.loadingMessage ||
                (noAiSource === "self_hosted"
                  ? copy.loading.openingPreview
                  : copy.loading.refiningGrok)}
            </span>
          ) : null}
          {result.duplicateCount > 0 ? (
            <span>{copy.duplicates(result.duplicateCount)}</span>
          ) : null}
          {result.anomalyCount > 0 ? (
            <button
              type="button"
              data-testid="bank-import-flags-filter"
              aria-pressed={flaggedFilterOn}
              title={copy.table.flagsFilterAria}
              onClick={() =>
                imp.setTableFilter((prev) =>
                  prev === "flagged" ? "all" : "flagged",
                )
              }
              className={cn(
                "captain-touch rounded-sm underline-offset-2",
                flaggedFilterOn
                  ? "text-[var(--captain-gold)] underline"
                  : "hover:text-foreground hover:underline",
              )}
            >
              {copy.flags(result.anomalyCount)}
            </button>
          ) : null}
        </div>
      </div>

      {noAiSource ? (
        <NoBuiltInAiHint
          source={noAiSource}
          spot="import_rows"
          show={hasUncategorizedRows}
        />
      ) : null}

      {imp.ruleAppliedRowIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 captain-type-meta text-muted-foreground">
          <span>{copy.autopilot.linesUpdated(imp.ruleAppliedRowIds.size)}</span>
          <ExplainNumberLink
            context={{
              topic: "autopilot-apply",
              count: imp.ruleAppliedRowIds.size,
            }}
            variant="icon"
            showIcon
          />
          {imp.lastRuleApplySnapshot && (
            <button
              type="button"
              onClick={imp.undoLastRuleApplies}
              className="captain-touch text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
            >
              {copy.autopilot.undo}
            </button>
          )}
        </div>
      )}

      {imp.isMobile ? (
        <div className="space-y-2" data-testid="bank-import-mobile-list">
          {imp.visibleRows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border/50 px-4 py-8 text-center text-xs text-muted-foreground">
              {emptyMessage}
            </p>
          ) : (
            imp.pagedRows.map((row) => (
              <BankImportRowMobile
                key={row.id}
                row={row}
                skipLabel={bankCsvRowSkipLabel(
                  imp.importRowMarks.get(row.id),
                  copy.table.rowSkipLabel,
                  imp.importRowSkipMatches?.get(row.id),
                  row.currency,
                  imp.formatLocale,
                )}
                options={optionsFor(row.flow)}
                budgetCopy={budgetCopy}
                categoryLabel={imp.categoryLabel}
                formatLocale={imp.formatLocale}
                copy={{
                  flowIn: copy.table.flowIn,
                  flowOut: copy.table.flowOut,
                  categoryAria: copy.table.categoryAria,
                  suggestCategory: copy.table.suggestCategory,
                  flagLabel: copy.table.flagLabel,
                }}
                remembered={payeeMatchesAnyRuleNeedle(
                  row.description,
                  imp.rememberedPayees,
                )}
                ruleApplied={imp.ruleAppliedRowIds.has(row.id)}
                onCategoryChange={(category) =>
                  imp.updateRowCategory(row.id, category)
                }
                onApplySuggestion={() => {
                  imp.applySuggestionForRow(row.id);
                  if (row.suggestedCategory) {
                    toast.message(
                      copy.toasts.appliedSuggestion(
                        imp.categoryLabel(row.suggestedCategory),
                      ),
                      { description: row.description },
                    );
                  }
                }}
                onRuleSaved={imp.applyRuleToImportRows}
              />
            ))
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-border/50">
          <table className="w-full text-left text-sm">
            <colgroup>
              <col className="w-[1%]" />
              <col className="w-[1%]" />
              <col />
              <col className="w-[1%]" />
              <col className="w-[1%]" />
              <col className="w-[1%]" />
              <col className="w-[1%]" />
            </colgroup>
            <thead className="border-b border-border/50 bg-muted/20 text-muted-foreground">
              <tr>
                <th className="whitespace-nowrap px-2 py-2 captain-type-label font-medium">
                  {copy.table.date}
                </th>
                <th className="whitespace-nowrap px-2 py-2 captain-type-label font-medium">
                  {copy.table.flow}
                </th>
                <th className="min-w-0 px-2 py-2 captain-type-label font-medium">
                  {copy.table.description}
                </th>
                <th className="whitespace-nowrap px-2 py-2 captain-type-label font-medium">
                  {copy.table.category}
                </th>
                <th className="w-8 px-1 py-2">
                  <span className="sr-only">
                    {imp.autopilotCopy.remembered}
                  </span>
                </th>
                <th className="whitespace-nowrap px-2 py-2 text-right captain-type-label font-medium">
                  {copy.table.amount}
                </th>
                <td className="p-0" />
              </tr>
            </thead>
            <tbody>
              {imp.visibleRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-3 py-6 text-center captain-type-meta text-muted-foreground"
                  >
                    {emptyMessage}
                  </td>
                </tr>
              ) : null}
              {imp.pagedRows.map((row) => {
                const flagsText = formatBankCsvFlagLabels(
                  row.flags,
                  copy.table.flagLabel,
                );
                const { fullText, details, ...payeeDisplay } =
                  bankCsvReviewDisplay(row);
                const detailsOpen = details != null && openDetails.has(row.id);
                const detailsId = `bank-import-details-${row.id}`;
                const suggestTitle =
                  row.suggestedCategory && !row.applied
                    ? copy.table.doubleClickApply(
                        imp.categoryLabel(row.suggestedCategory),
                      )
                    : undefined;
                const skipLabel = bankCsvRowSkipLabel(
                  imp.importRowMarks.get(row.id),
                  copy.table.rowSkipLabel,
                  imp.importRowSkipMatches?.get(row.id),
                  row.currency,
                  imp.formatLocale,
                );
                const rowTitle = [suggestTitle, flagsText, skipLabel]
                  .filter(Boolean)
                  .join(" · ");
                const rowElement = (
                  <tr
                    data-import-mark={skipLabel ? "skip" : "save"}
                    className="border-b border-border/30 last:border-0"
                    onDoubleClick={() => {
                      if (
                        row.suggestedCategory &&
                        row.suggestionDelta != null &&
                        !row.applied
                      ) {
                        imp.applySuggestionForRow(row.id);
                        toast.message(
                          copy.toasts.appliedSuggestion(
                            imp.categoryLabel(row.suggestedCategory ?? ""),
                          ),
                          {
                            description: row.description,
                          },
                        );
                      }
                    }}
                    title={rowTitle || undefined}
                  >
                    <td
                      className={cn(
                        "whitespace-nowrap px-2 py-1.5 font-mono tabular-nums",
                        skipLabel && "text-muted-foreground",
                      )}
                    >
                      {formatDate(row.date, imp.formatLocale)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5">
                      <Badge
                        variant="outline"
                        className={cn(
                          "font-mono",
                          !skipLabel &&
                            row.flow === "income" &&
                            "border-[var(--captain-gold)]/35 text-[var(--captain-gold)]",
                          skipLabel && "text-muted-foreground",
                        )}
                      >
                        {row.flow === "income"
                          ? copy.table.flowIn
                          : copy.table.flowOut}
                      </Badge>
                    </td>
                    <td
                      className="min-w-0 max-w-0 px-2 py-1.5"
                      title={
                        flagsText ? `${fullText} · ${flagsText}` : fullText
                      }
                    >
                      <span className="flex min-w-0 items-start gap-1.5">
                        <span className="min-w-0 flex-1">
                          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                            <span
                              className={cn(
                                "min-w-0 max-w-full truncate font-medium",
                                skipLabel && "text-muted-foreground",
                              )}
                            >
                              {payeeDisplay.title || row.description}
                            </span>
                            {skipLabel ? (
                              <span
                                className="min-w-0 max-w-full captain-type-meta font-normal tabular-nums text-muted-foreground"
                                title={skipLabel}
                              >
                                {skipLabel}
                              </span>
                            ) : null}
                          </span>
                          {payeeDisplay.memo ? (
                            <span
                              className="mt-0.5 block min-w-0 truncate captain-type-meta text-muted-foreground"
                              translate="no"
                            >
                              {payeeDisplay.memo}
                            </span>
                          ) : null}
                        </span>
                        {flagsText ? (
                          <>
                            <span
                              className="mt-1.5 size-1.5 shrink-0 rounded-full bg-amber-600/85 dark:bg-amber-400/85"
                              aria-hidden
                              title={flagsText}
                            />
                            <span className="sr-only">{flagsText}</span>
                          </>
                        ) : null}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5">
                      <div className="flex items-start gap-1">
                        <BudgetWritableCategoryField
                          id={`bank-csv-cat-${row.id}`}
                          fieldClassName="min-w-0 flex-1"
                          ariaLabel={`${copy.table.categoryAria}: ${payeeDisplay.title || row.description}`}
                          category={row.category}
                          onCategoryChange={(category) =>
                            imp.updateRowCategory(row.id, category)
                          }
                          options={optionsFor(row.flow)}
                          copy={budgetCopy}
                          flow={row.flow}
                          suggestionValue={
                            row.suggestedCategory && !row.applied
                              ? row.suggestedCategory
                              : null
                          }
                          className="w-full min-w-[16rem]"
                        />
                        {row.suggestedCategory && !row.applied ? (
                          <button
                            type="button"
                            className="inline-flex shrink-0 items-center text-[var(--captain-gold)]"
                            onClick={() => {
                              const suggested = row.suggestedCategory;
                              if (suggested)
                                imp.updateRowCategory(row.id, suggested);
                            }}
                            title={copy.table.suggestCategory(
                              imp.categoryLabel(row.suggestedCategory),
                            )}
                          >
                            <Plus className="size-3" aria-hidden />
                          </button>
                        ) : row.applied ? (
                          <Check
                            className="inline size-3 shrink-0 text-emerald-400"
                            aria-hidden
                          />
                        ) : null}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-1 py-1.5">
                      <BudgetSaveAsRuleButton
                        payee={row.description}
                        category={row.category}
                        flow={row.flow}
                        amount={row.amount}
                        constrainAmount={false}
                        remembered={payeeMatchesAnyRuleNeedle(
                          row.description,
                          imp.rememberedPayees,
                        )}
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2"
                        quietFeedback
                        allowAdjust={false}
                        onSaved={imp.applyRuleToImportRows}
                      />
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono">
                      <span
                        className={cn(
                          "inline-flex items-center justify-end gap-0.5 whitespace-nowrap font-mono tabular-nums",
                          skipLabel
                            ? "text-muted-foreground"
                            : row.flow === "expense"
                              ? "text-[var(--captain-crimson)]"
                              : "text-[var(--captain-gold)]",
                        )}
                      >
                        {row.flow === "expense" ? (
                          <Minus className="size-3 shrink-0" aria-hidden />
                        ) : (
                          <Plus className="size-3 shrink-0" aria-hidden />
                        )}
                        <span>
                          <FormattedAmount
                            text={formatEur(row.amount, true, imp.formatLocale)}
                          />
                        </span>
                      </span>
                    </td>
                    <td className="py-1.5 pr-1 text-right">
                      {details ? (
                        <BookingBankDetailsToggle
                          open={detailsOpen}
                          controls={detailsId}
                          label={budgetCopy.inbox.bankDetailsAria(
                            payeeDisplay.title || row.description,
                          )}
                          onToggle={() => toggleDetails(row.id)}
                        />
                      ) : null}
                    </td>
                  </tr>
                );
                return (
                  <Fragment key={row.id}>
                    {rowElement}
                    {details && detailsOpen ? (
                      <tr className="border-b border-border/30 bg-muted/[0.04] last:border-0">
                        <td colSpan={7} className="px-4 pb-3 pt-2">
                          <BookingBankDetails
                            id={detailsId}
                            details={details}
                            labels={budgetCopy.miniSheet}
                          />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {imp.visibleRows.length > BANK_CSV_REVIEW_PAGE_SIZE ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 captain-type-meta text-muted-foreground">
          <span className="whitespace-nowrap tabular-nums">
            {copy.tablePager.showing(
              imp.safeTablePage * BANK_CSV_REVIEW_PAGE_SIZE + 1,
              Math.min(
                (imp.safeTablePage + 1) * BANK_CSV_REVIEW_PAGE_SIZE,
                imp.visibleRows.length,
              ),
              imp.visibleRows.length,
            )}
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className={cn(
                "h-8",
                imp.isMobile && "captain-touch h-10 min-h-10",
              )}
              disabled={imp.safeTablePage <= 0}
              onClick={() => imp.setTablePage((p) => Math.max(0, p - 1))}
            >
              {copy.tablePager.prev}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className={cn(
                "h-8",
                imp.isMobile && "captain-touch h-10 min-h-10",
              )}
              disabled={imp.safeTablePage >= imp.tablePageCount - 1}
              onClick={() =>
                imp.setTablePage((p) => Math.min(imp.tablePageCount - 1, p + 1))
              }
            >
              {copy.tablePager.next}
            </Button>
          </div>
        </div>
      ) : null}

      {imp.suggestionCount > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className={cn(
              "gap-2 border-border/70",
              imp.isMobile ? "captain-touch h-11 min-h-11" : "h-10",
            )}
            onClick={imp.applySuggestions}
          >
            <Check className="size-4" aria-hidden />
            {copy.saveSection.applySuggestionsCount(imp.suggestionCount)}
          </Button>
        </div>
      ) : null}
    </>
  );
}
