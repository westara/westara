"use client";

import { useTranslations } from "next-intl";
import {
  type ComponentProps,
  Fragment,
  useCallback,
  useState,
  useSyncExternalStore,
} from "react";
import {
  BookingBankDetails,
  BookingBankDetailsToggle,
} from "@/components/captain/budget/booking-bank-details";
import { BookingMerchantMark } from "@/components/captain/budget/booking-merchant-mark";
import { BudgetImportSourceCell } from "@/components/captain/budget/budget-import-source-cell";
import { BudgetInboxCategoryCellView } from "@/components/captain/budget/budget-inbox-category-cell";
import {
  type SortColumn,
  SortIndicator,
} from "@/components/captain/budget/budget-inbox-sort-indicator";
import {
  BudgetRowCategoryPicker,
  budgetRowCategoryOwnsEvent,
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
import type { BudgetRowCategory } from "@/hooks/use-budget-row-category";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import {
  bookingBankDetails,
  bookingPurposeSummary,
} from "@/lib/captain/budget/booking-bank-details-shared";
import type { BudgetBulkCheckState } from "@/lib/captain/budget/budget-bulk-delete-shared";
import { isUncategorizedBudgetCategory } from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetImportSourceDisplay,
  budgetTransactionShowsImportProvenance,
} from "@/lib/captain/budget/budget-import-source-display-shared";
import {
  budgetInboxCategoryColumnWidth,
  budgetInboxPayeeColumnWidth,
  budgetInboxTableIsCompact,
} from "@/lib/captain/budget/budget-inbox-column-layout-shared";
import {
  type BudgetInboxDayGroup,
  formatBudgetInboxDayHeading,
} from "@/lib/captain/budget/budget-inbox-list-shared";
import {
  budgetInboxPayeeDisplay,
  formatBudgetInboxDayMeta,
} from "@/lib/captain/budget/budget-inbox-payee-display-shared";
import { budgetInboxCategoryCellFromRow } from "@/lib/captain/budget/budget-split-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import {
  BUDGET_FOCUS_COLUMN_CLASS,
  BUDGET_FOCUS_COLUMN_HEADER_CLASS,
  BUDGET_INBOX_ROW_LINE_CLASS,
} from "@/lib/captain/budget/budget-ui-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

type InboxTableCopy = {
  tableDate: string;
  tablePayee: string;
  tableCategory: string;
  tableImportNote: string;
  tableImportNoteHint: string;
  tableAmount: string;
  tableSum: string;
  tableSumAria: string;
  tableSumPartial: string;
};

/** Select mode for bulk delete. Absent = plain list, click edits. */
export type BudgetInboxSelection = {
  selected: ReadonlySet<string>;
  pageState: BudgetBulkCheckState;
  onToggleRow: (id: string, range?: boolean) => void;
  onTogglePage: () => void;
  selectPageAria: string;
  selectRowAria: (label: string, date: string, amount: string) => string;
};

type InboxRowCopy = {
  bankDetailsAria: (label: string) => string;
  editRowAria: (label: string) => string;
  partsWhisper: (count: number) => string;
  recategorizeHint: string;
};

export function BudgetInboxDesktopTable({
  pageRows,
  sortColumn,
  sortDesc,
  onToggleSort,
  onEdit,
  importSourceForRow,
  categoryLabel,
  spend,
  inbox,
  detailLabels,
  sumFormatted,
  sumAmountClass,
  sumIsPartial,
  sumTransferNote,
  suggestedContractIds,
  dayGroups = null,
  selection = null,
  rowCategory = null,
  settled,
}: {
  pageRows: BudgetTransactionRow[];
  /**
   * Date-sorted rows grouped by day. Each day gets a sticky heading with its
   * total, and the Day column narrows to a gutter.
   */
  dayGroups?: BudgetInboxDayGroup<BudgetTransactionRow>[] | null;
  sortColumn: SortColumn;
  sortDesc: boolean;
  onToggleSort: (column: SortColumn) => void;
  onEdit: (row: BudgetTransactionRow) => void;
  importSourceForRow: (row: BudgetTransactionRow) => BudgetImportSourceDisplay;
  categoryLabel: (category: string) => string;
  spend: InboxTableCopy;
  inbox: InboxRowCopy;
  detailLabels: ComponentProps<typeof BookingBankDetails>["labels"];
  sumFormatted: string;
  sumAmountClass: string;
  sumIsPartial: boolean;
  /** "excl. 1 transfer" when own-account transfers stay out of the sum. */
  sumTransferNote?: string | null;
  suggestedContractIds?: ReadonlySet<string>;
  selection?: BudgetInboxSelection | null;
  /** Set the category in the row. Absent = the row only shows it. */
  rowCategory?: BudgetRowCategory | null;
  /** Rows that just got a category and wait for the list to reopen. */
  settled?: ReadonlyMap<string, unknown>;
}) {
  const { flowActual, signed, formatLocale } = useFormatBaseMoney();
  const tReview = useTranslations("budget.review");
  const grouped = dayGroups != null;
  const [openDetails, setOpenDetails] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const toggleDetails = (id: string) =>
    setOpenDetails((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const [shell, setShell] = useState<HTMLDivElement | null>(null);
  // Beside the categories the table is narrow: category moves under the
  // payee and its column goes, so the account line keeps its room.
  const subscribeShellWidth = useCallback(
    (onStoreChange: () => void) => {
      if (shell == null || typeof ResizeObserver === "undefined") {
        return () => {};
      }
      const observer = new ResizeObserver(onStoreChange);
      observer.observe(shell);
      return () => observer.disconnect();
    },
    [shell],
  );
  const compact = useSyncExternalStore(
    subscribeShellWidth,
    () => budgetInboxTableIsCompact(shell?.clientWidth ?? null),
    () => false,
  );
  const columnCount = (compact ? 4 : 5) + (selection ? 1 : 0);
  const payeeColWidth = budgetInboxPayeeColumnWidth(
    pageRows.flatMap((row) => {
      const { title, memo } = budgetInboxPayeeDisplay(row.payee, {
        imported: Boolean(row.importHash?.trim()),
        bankPayee: row.bankPayee,
      });
      return [title, bookingPurposeSummary(memo) ?? ""];
    }),
  );
  const categoryColWidth = budgetInboxCategoryColumnWidth(
    pageRows.map((row) => {
      const cell = budgetInboxCategoryCellFromRow(row);
      if (cell.kind === "whisper") return inbox.partsWhisper(cell.partCount);
      // The row shows the prompt then, which is longer than the name.
      return rowCategory &&
        !selection &&
        isUncategorizedBudgetCategory(cell.category)
        ? tReview("choose")
        : categoryLabel(cell.category);
    }),
  );
  const renderRow = (row: BudgetTransactionRow) => {
    const payee = budgetInboxPayeeDisplay(row.payee, {
      imported: Boolean(row.importHash?.trim()),
      bankPayee: row.bankPayee,
    });
    const payeeTitle = payee.title || row.payee || "—";
    const details = bookingBankDetails({
      title: payeeTitle,
      memo: payee.memo,
      payee: row.payee,
      bankPayee: row.bankPayee,
    });
    const purpose = bookingPurposeSummary(payee.memo);
    const detailsOpen = details != null && openDetails.has(row.id);
    const detailsId = `budget-inbox-details-${row.id}`;
    const categoryCell = budgetInboxCategoryCellFromRow(row);
    const categoryAria =
      categoryCell.kind === "whisper"
        ? inbox.partsWhisper(categoryCell.partCount)
        : categoryLabel(categoryCell.category);
    const ariaName = payeeTitle !== "—" ? payeeTitle : categoryAria;
    const dayMeta = formatBudgetInboxDayMeta(row.date, formatLocale);
    const isSelected = selection?.selected.has(row.id) ?? false;
    const amountText = flowActual(row.amount, row.flow);
    const activate = (range = false) => {
      if (selection) selection.onToggleRow(row.id, range);
      else onEdit(row);
    };
    const isSettled = settled?.has(row.id) ?? false;
    const picker =
      rowCategory && !selection && budgetRowTakesCategory(row) ? (
        isSettled ? (
          <BudgetRowSettledCategory
            row={row}
            rowCategory={rowCategory}
            stacked={!compact}
          />
        ) : (
          <BudgetRowCategoryPicker row={row} rowCategory={rowCategory} />
        )
      ) : null;
    const rowElement = (
      <Tooltip trackCursorAxis="x" disableHoverablePopup>
        <TooltipTrigger
          render={
            <tr
              className={cn(
                "budget-inbox-row group cursor-pointer border-b border-border/40 last:border-0",
                budgetTransactionShowsImportProvenance(row.importHash) &&
                  "bg-muted/[0.015]",
                isSelected && "bg-[var(--captain-gold)]/8",
                isSettled && "budget-inbox-row--settled",
              )}
              onClick={(e) => {
                // The picker's list hangs in a portal, so its clicks arrive
                // here too. They belong to the category, not to the row.
                if (budgetRowCategoryOwnsEvent(e)) return;
                activate(e.shiftKey);
              }}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  activate();
                }
              }}
              tabIndex={0}
              aria-label={
                selection
                  ? selection.selectRowAria(
                      ariaName,
                      formatDate(row.date, formatLocale),
                      amountText,
                    )
                  : inbox.editRowAria(ariaName)
              }
            />
          }
        >
          {selection ? (
            <td className="w-9 align-middle px-2 py-2.5 sm:py-3">
              <input
                type="checkbox"
                checked={isSelected}
                aria-label={selection.selectRowAria(
                  ariaName,
                  formatDate(row.date, formatLocale),
                  amountText,
                )}
                className="size-4 cursor-pointer rounded border-border accent-[var(--captain-gold)]"
                onClick={(event) => {
                  event.stopPropagation();
                  selection.onToggleRow(row.id, event.shiftKey);
                }}
                onChange={() => undefined}
              />
            </td>
          ) : null}
          <td className="align-middle px-2 py-2.5 sm:py-3">
            {grouped ? null : dayMeta ? (
              <time
                className={cn(
                  "block font-mono tabular-nums text-muted-foreground",
                  BUDGET_INBOX_ROW_LINE_CLASS,
                )}
                dateTime={row.date}
              >
                {dayMeta}
              </time>
            ) : (
              <span
                className={cn(
                  "block text-muted-foreground/40",
                  BUDGET_INBOX_ROW_LINE_CLASS,
                )}
              >
                —
              </span>
            )}
          </td>
          {compact ? null : (
            <td className="overflow-hidden align-middle px-3.5 py-2.5 sm:px-4 sm:py-3">
              {picker ?? (
                <BudgetInboxCategoryCellView
                  cell={categoryCell}
                  flow={row.flow}
                  categoryLabel={categoryLabel}
                  partsWhisper={inbox.partsWhisper}
                  className={BUDGET_INBOX_ROW_LINE_CLASS}
                />
              )}
            </td>
          )}
          <td className="max-w-0 overflow-hidden align-middle px-3.5 py-2.5 sm:px-4 sm:py-3">
            <span className="block min-w-0 overflow-hidden">
              <span className="flex min-w-0 items-center gap-2">
                <BookingMerchantMark
                  payee={row.payee}
                  bankPayee={row.bankPayee}
                  category={row.category}
                  flow={row.flow}
                  fallback="monogram"
                  monogramLabel={payeeTitle}
                />
                <span
                  className={cn(
                    "block min-w-0 truncate font-medium text-foreground",
                    BUDGET_INBOX_ROW_LINE_CLASS,
                  )}
                  title={row.payee?.trim() || undefined}
                >
                  {payeeTitle}
                </span>
                {row.contractId && suggestedContractIds?.has(row.contractId) ? (
                  <BudgetContractSuggestedBadge />
                ) : null}
              </span>
              {compact ? (
                <span
                  className="mt-0.5 block min-w-0 truncate pl-10 captain-type-meta text-foreground/75"
                  data-budget-inbox-row-category
                >
                  {picker ?? categoryAria}
                </span>
              ) : null}
              {purpose ? (
                <span
                  className="mt-0.5 block min-w-0 truncate pl-10 captain-type-meta text-muted-foreground"
                  title={payee.memo ?? undefined}
                  translate="no"
                >
                  {purpose}
                </span>
              ) : null}
            </span>
          </td>
          <td className="min-w-0 overflow-hidden align-middle px-3.5 py-2.5 sm:px-4 sm:py-3">
            <BudgetImportSourceCell display={importSourceForRow(row)} />
          </td>
          <td
            className={cn(
              BUDGET_FOCUS_COLUMN_CLASS,
              "align-middle px-3.5 py-2.5 text-right sm:px-4 sm:py-3",
              row.flow === "income"
                ? "text-[var(--captain-gold)]"
                : "text-[var(--captain-crimson)]",
            )}
          >
            <span
              className={cn(
                "block font-mono font-semibold tabular-nums tracking-tight",
                BUDGET_INBOX_ROW_LINE_CLASS,
              )}
            >
              <FormattedAmount text={amountText} />
            </span>
          </td>
          <td className="align-middle py-2.5 pr-1 text-right sm:py-3">
            {details ? (
              <BookingBankDetailsToggle
                open={detailsOpen}
                controls={detailsId}
                label={inbox.bankDetailsAria(ariaName)}
                onToggle={() => toggleDetails(row.id)}
              />
            ) : null}
          </td>
        </TooltipTrigger>
        {selection || picker ? null : (
          <TooltipContent
            variant="panel"
            className="px-2.5 py-1 font-normal text-muted-foreground shadow-none"
          >
            {inbox.recategorizeHint}
          </TooltipContent>
        )}
      </Tooltip>
    );
    return (
      <Fragment key={row.id}>
        {rowElement}
        {details && detailsOpen ? (
          <tr className="border-b border-border/40 bg-muted/[0.04]">
            <td colSpan={columnCount + 1} className="px-4 pb-4 pt-3 sm:px-6">
              <BookingBankDetails
                id={detailsId}
                details={details}
                labels={detailLabels}
                importLabel={row.importNote}
              />
            </td>
          </tr>
        ) : null}
      </Fragment>
    );
  };

  return (
    <div
      ref={setShell}
      className="fleet-table-shell fleet-table-shell--calm min-w-0 w-full overflow-clip rounded-none"
    >
      <table
        className="budget-inbox-table w-full min-w-0 text-sm"
        data-budget-inbox-grouped={grouped || undefined}
      >
        <colgroup>
          {selection ? <col className="w-9" /> : null}
          <col className={grouped ? "w-[2.5rem]" : "w-[4.5rem]"} />
          {compact ? null : <col style={{ width: categoryColWidth }} />}
          {/* Empfänger tracks the visible name. Konto takes the spare width. */}
          <col style={{ width: payeeColWidth }} />
          <col />
          <col className="w-[8rem]" />
          <col className="w-10" />
        </colgroup>
        <thead>
          <tr className="budget-inbox-head captain-type-label group border-b border-border/40 text-left text-muted-foreground">
            {selection ? (
              <th className="w-9 px-2 py-2.5">
                <input
                  type="checkbox"
                  checked={selection.pageState === "all"}
                  ref={(input) => {
                    if (input) {
                      input.indeterminate = selection.pageState === "some";
                    }
                  }}
                  aria-label={selection.selectPageAria}
                  className="size-4 cursor-pointer rounded border-border accent-[var(--captain-gold)]"
                  onChange={selection.onTogglePage}
                />
              </th>
            ) : null}
            <th
              className="p-0"
              aria-sort={
                sortColumn === "date"
                  ? sortDesc
                    ? "descending"
                    : "ascending"
                  : "none"
              }
            >
              <button
                type="button"
                className="group flex w-full items-center whitespace-nowrap px-2 py-2.5 text-left font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40"
                onClick={() => onToggleSort("date")}
                aria-label={grouped ? spend.tableDate : undefined}
                title={grouped ? spend.tableDate : undefined}
              >
                {grouped ? null : spend.tableDate}
                <SortIndicator
                  column="date"
                  activeColumn={sortColumn}
                  isDesc={sortDesc}
                />
              </button>
            </th>
            {compact ? null : (
              <th
                className="overflow-hidden p-0"
                aria-sort={
                  sortColumn === "category"
                    ? sortDesc
                      ? "descending"
                      : "ascending"
                    : "none"
                }
              >
                <button
                  type="button"
                  className="group flex w-full items-center whitespace-nowrap px-3.5 py-2.5 text-left font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40 sm:px-4"
                  onClick={() => onToggleSort("category")}
                >
                  {spend.tableCategory}
                  <SortIndicator
                    column="category"
                    activeColumn={sortColumn}
                    isDesc={sortDesc}
                  />
                </button>
              </th>
            )}
            <th
              className="max-w-0 overflow-hidden p-0"
              aria-sort={
                sortColumn === "payee" || (compact && sortColumn === "category")
                  ? sortDesc
                    ? "descending"
                    : "ascending"
                  : "none"
              }
            >
              <div className="flex min-w-0 items-center">
                <button
                  type="button"
                  className={cn(
                    "group flex items-center px-3.5 py-2.5 text-left font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40 sm:px-4",
                    compact ? "pr-1.5 sm:pr-1.5" : "w-full",
                  )}
                  onClick={() => onToggleSort("payee")}
                >
                  {spend.tablePayee}
                  <SortIndicator
                    column="payee"
                    activeColumn={sortColumn}
                    isDesc={sortDesc}
                  />
                </button>
                {compact ? (
                  // Category sits under the payee here; its sort comes along.
                  <button
                    type="button"
                    className="group flex items-center whitespace-nowrap px-1.5 py-2.5 text-left font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40"
                    onClick={() => onToggleSort("category")}
                  >
                    <span
                      aria-hidden
                      className="mr-1.5 text-muted-foreground/50"
                    >
                      /
                    </span>
                    {spend.tableCategory}
                    <SortIndicator
                      column="category"
                      activeColumn={sortColumn}
                      isDesc={sortDesc}
                    />
                  </button>
                ) : null}
              </div>
            </th>
            <th
              className="min-w-0 overflow-hidden p-0"
              aria-sort={
                sortColumn === "importNote"
                  ? sortDesc
                    ? "descending"
                    : "ascending"
                  : "none"
              }
            >
              <button
                type="button"
                className="group flex w-full items-center px-3.5 py-2.5 text-left font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40 sm:px-4"
                onClick={() => onToggleSort("importNote")}
                title={spend.tableImportNoteHint}
              >
                {spend.tableImportNote}
                <SortIndicator
                  column="importNote"
                  activeColumn={sortColumn}
                  isDesc={sortDesc}
                />
              </button>
            </th>
            <th
              className={cn("w-[8rem] p-0", BUDGET_FOCUS_COLUMN_HEADER_CLASS)}
              aria-sort={
                sortColumn === "amount"
                  ? sortDesc
                    ? "descending"
                    : "ascending"
                  : "none"
              }
            >
              <button
                type="button"
                className="group flex w-full items-center justify-end px-3.5 py-2.5 text-right font-medium text-foreground/80 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40 sm:px-4"
                onClick={() => onToggleSort("amount")}
              >
                {spend.tableAmount}
                <SortIndicator
                  column="amount"
                  activeColumn={sortColumn}
                  isDesc={sortDesc}
                />
              </button>
            </th>
            <td className="p-0" />
          </tr>
        </thead>
        <tbody>
          {grouped
            ? dayGroups.map((group) => {
                const heading =
                  formatBudgetInboxDayHeading(group.date, formatLocale) || "—";
                return (
                  <Fragment key={`${group.date}-${group.rows[0]?.id ?? ""}`}>
                    <tr className="budget-inbox-day">
                      <th
                        colSpan={columnCount - 1}
                        scope="colgroup"
                        className="px-2 py-1.5 text-left font-medium"
                      >
                        <time dateTime={group.date || undefined}>
                          {heading}
                        </time>
                      </th>
                      <td className="px-3.5 py-1.5 text-right sm:px-4">
                        <span className="font-mono text-xs tabular-nums text-muted-foreground">
                          <FormattedAmount text={signed(group.total)} />
                        </span>
                      </td>
                      <td className="p-0" />
                    </tr>
                    {group.rows.map(renderRow)}
                  </Fragment>
                );
              })
            : pageRows.map(renderRow)}
        </tbody>
        <tfoot>
          <tr className="border-t border-border/50 bg-muted/12">
            <td
              colSpan={columnCount - 1}
              className="px-3.5 py-3 captain-type-meta font-medium tracking-wide text-muted-foreground/75 sm:px-4"
            >
              <span className="sr-only">{spend.tableSumAria}. </span>
              {spend.tableSum}
              {sumIsPartial ? (
                <span className="ml-1.5 font-normal text-muted-foreground/55">
                  · {spend.tableSumPartial}
                </span>
              ) : null}
              {sumTransferNote ? (
                <span className="ml-1.5 font-normal text-muted-foreground/55">
                  · {sumTransferNote}
                </span>
              ) : null}
            </td>
            <td
              className={cn(
                BUDGET_FOCUS_COLUMN_CLASS,
                "px-3.5 py-3 text-right sm:px-4",
                sumAmountClass,
              )}
            >
              <span
                className={cn(
                  "block font-mono font-semibold tabular-nums tracking-tight",
                  BUDGET_INBOX_ROW_LINE_CLASS,
                )}
              >
                <FormattedAmount text={sumFormatted} />
              </span>
            </td>
            <td className="p-0" />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
