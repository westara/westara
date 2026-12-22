"use client";

import { Inbox, Loader2, Plus, ScanSearch } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { CaptainGhostOverflowButton } from "@/components/captain/captain-ghost-overflow-button";
import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { BudgetContractStatusIcon } from "@/components/captain/contracts/budget-contract-status-icon";
import { BudgetContractsFormSheet } from "@/components/captain/contracts/budget-contracts-form-sheet";
import { BudgetContractsInboxSheet } from "@/components/captain/contracts/budget-contracts-inbox-sheet";
import {
  BudgetContractsFixedCosts,
  BudgetContractsMobileList,
} from "@/components/captain/contracts/budget-contracts-mobile-list";
import {
  BudgetContractsMobileViewToggle,
  BudgetContractsViewToggle,
} from "@/components/captain/contracts/budget-contracts-view-toggle";
import { ContractRenewalNote } from "@/components/captain/contracts/contract-renewal-note";
import { HouseholdPersonFilterChip } from "@/components/captain/household/household-person-filter-chip";
import { Illustration } from "@/components/captain/illustration";
import { useIntroSceneCopy } from "@/components/captain/intro-scene/intro-scene";
import { BudgetCompanionNotices } from "@/components/captain/notices/notice-surfaces";
import {
  TableSortHead,
  toggleTableSort,
} from "@/components/captain/table-sort-head";
import { AmountDisplay } from "@/components/ui/amount-display";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useContractCategoryTitle } from "@/hooks/use-contract-category-title";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { overviewScopeKey } from "@/lib/captain/ai/overview-insights-shared";
import {
  type BudgetCompanionAudit,
  buildBudgetCompanionNudgeDrafts,
} from "@/lib/captain/budget/budget-companion-nudges-shared";
import { BUDGET_ROW_BASE_CLASS } from "@/lib/captain/budget/budget-ui-shared";
import {
  createHouseholdContractClient,
  deleteHouseholdContractClient,
  listHouseholdContractsClient,
  patchHouseholdContractClient,
  scanHouseholdContractsClient,
  splitHouseholdContractClient,
} from "@/lib/captain/contracts/contracts-api-client";
import {
  contractLastDebitIso,
  contractShowsPriceIncreaseBadge,
} from "@/lib/captain/contracts/contracts-row-flags-shared";
import {
  CONTRACT_HELP_HREF,
  type HouseholdContractRow,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";
import {
  CONTRACT_LIST_VIEW_DEFAULT,
  CONTRACT_TABLE_SORT_DEFAULT,
  CONTRACT_TABLE_SORT_DEFAULT_DESC,
  type ContractTableSortKey,
  contractListSubtitle,
  contractsHaveMultipleCategories,
  earliestActiveContractDebit,
  groupHouseholdContractRowsByCategory,
  readContractListView,
  sortHouseholdContractRows,
  splitContractBookRows,
  subscribeContractListView,
  sumActiveMonthlyByCurrency,
  sumYearlyPaymentsByCurrency,
  writeContractListView,
  type YearlyPaymentCurrencySum,
} from "@/lib/captain/contracts/contracts-table-shared";
import { LOAN_OBLIGATION_CHANGED_EVENT } from "@/lib/captain/contracts/loan-obligation-links-shared";
import {
  formatDate,
  formatDateDayShortMonth,
} from "@/lib/captain/core/formatters";
import {
  CAPTAIN_EMPTY_BTN_GOLD,
  CAPTAIN_EMPTY_LINK_CLASS,
  CAPTAIN_HEADER_ACTION_CLASS,
} from "@/lib/captain/core/ui-classes-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
  serializeHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

/** Shared with TableSortHead `px-2`. First-line box is 24px. */
const CONTRACT_ROW_CELL = "px-2 py-2.5 align-top";
const CONTRACT_ROW_LINE = "inline-flex h-6 items-center";

function ContractYearlyPaymentSums({
  sums,
  mark,
  className,
}: {
  sums: YearlyPaymentCurrencySum[];
  mark?: string;
  className?: string;
}) {
  if (sums.length === 0) return null;
  return (
    <span className="inline-flex shrink-0 flex-col items-end">
      <span
        className={cn(
          "inline-flex items-end justify-end",
          sums.length === 1 ? CONTRACT_ROW_LINE : "flex-col gap-0.5",
        )}
      >
        {sums.map((item) => (
          <AmountDisplay
            key={item.currency}
            value={item.total}
            currency={item.currency}
            size="md"
            signed={false}
            className={className}
          />
        ))}
      </span>
      {mark ? (
        <span className="captain-type-meta text-muted-foreground">{mark}</span>
      ) : null}
    </span>
  );
}

function ContractBookRow({
  row,
  showCategory,
  reminderSoon,
  onOpen,
}: {
  row: HouseholdContractRow;
  showCategory: boolean;
  reminderSoon: boolean;
  onOpen: (row: HouseholdContractRow) => void;
}) {
  const t = useTranslations("pages.budgetContracts");
  const formatLocale = useFormatLocale();
  const categoryTitle = useContractCategoryTitle();
  const title = visibleContractName(row.displayName, t("untitled"));
  const quiet = row.status === "paused" || row.status === "ended";
  const lastDebitIso = contractLastDebitIso(row);
  const showPriceBadge = contractShowsPriceIncreaseBadge(row);
  const subtitle = contractListSubtitle({
    status: row.status,
    categoryLabel:
      showCategory && row.category ? categoryTitle(row.category) : null,
    debitDateLabel: lastDebitIso
      ? formatDateDayShortMonth(lastDebitIso, formatLocale)
      : null,
    pausedLabel: t("pausedInline"),
    endedLabel: t("endedInline"),
  });
  const noticeDate =
    reminderSoon && row.noticeBy
      ? formatDate(row.noticeBy, formatLocale)
      : null;

  return (
    <TableRow
      className={cn(
        BUDGET_ROW_BASE_CLASS,
        "cursor-pointer captain-focus-ring captain-touch",
        quiet && "text-muted-foreground",
      )}
      tabIndex={0}
      aria-label={subtitle ? `${title}, ${subtitle}` : title}
      onClick={() => onOpen(row)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen(row);
        }
      }}
    >
      <TableCell className={cn(CONTRACT_ROW_CELL, "whitespace-normal")}>
        <div className="flex min-w-0 items-start gap-3">
          <BudgetCategoryTile category={row.category ?? ""} />
          <div className="min-w-0">
            <p
              className={cn(
                "text-base leading-6",
                quiet ? "font-normal" : "font-medium",
              )}
            >
              {title}
              {showPriceBadge ? (
                <span className="ml-1.5 inline-flex items-center rounded-full bg-muted px-1.5 py-0.5 text-[var(--captain-gold)] captain-type-meta">
                  {t("priceIncreaseBadge")}
                </span>
              ) : null}
            </p>
            {subtitle || noticeDate || row.status !== "active" ? (
              <p className="captain-type-meta text-muted-foreground">
                {row.status !== "active" ? (
                  <BudgetContractStatusIcon
                    status={row.status}
                    label={t(`statuses.${row.status}`)}
                    className="mr-1.5 align-text-bottom"
                  />
                ) : null}
                {subtitle ? <FormattedNumericText text={subtitle} /> : null}
                {noticeDate ? (
                  <span className="ml-1.5 inline-flex items-center rounded-full bg-[color-mix(in_srgb,var(--captain-gold)_14%,transparent)] px-1.5 py-0.5 text-[var(--captain-gold)]">
                    {t("noticeSoonChip")}
                    {" · "}
                    <FormattedNumericText text={noticeDate} />
                  </span>
                ) : null}
              </p>
            ) : null}
          </div>
        </div>
      </TableCell>
      <TableCell className={cn(CONTRACT_ROW_CELL, "text-right")}>
        {row.lastAmount != null ? (
          <div className="flex flex-col items-end">
            <span className={cn(CONTRACT_ROW_LINE, "justify-end")}>
              <AmountDisplay
                value={row.lastAmount}
                currency={row.currency}
                size="md"
                signed={false}
                className={
                  quiet
                    ? "font-normal text-muted-foreground"
                    : "text-foreground"
                }
              />
            </span>
            <span className="captain-type-meta text-muted-foreground">
              {t(`cadences.${row.cadence}`)}
            </span>
          </div>
        ) : null}
      </TableCell>
    </TableRow>
  );
}

function ContractStatusTableSection({
  rows,
  heading,
  headingId,
  reminderSet,
  onOpen,
}: {
  rows: HouseholdContractRow[];
  heading: string;
  headingId: string;
  reminderSet: Set<string>;
  onOpen: (row: HouseholdContractRow) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <TableBody>
      <TableRow className="hover:bg-transparent">
        <TableCell colSpan={2} className="border-0 px-2 pt-6 pb-1">
          <h2
            id={headingId}
            className="captain-type-label uppercase tracking-[0.12em] text-muted-foreground"
          >
            {heading}
          </h2>
        </TableCell>
      </TableRow>
      {rows.map((row) => (
        <ContractBookRow
          key={row.id}
          row={row}
          showCategory
          reminderSoon={reminderSet.has(row.id)}
          onOpen={onOpen}
        />
      ))}
    </TableBody>
  );
}

export function BudgetContractsClient({
  shell,
  initialRows,
  reminderIds,
  today,
  companionAudit = null,
}: {
  shell: { eyebrow: string; title: string; description: string };
  initialRows: HouseholdContractRow[];
  reminderIds: string[];
  /** Calendar day `YYYY-MM-DD` from the server, so the next debit matches SSR. */
  today: string;
  companionAudit?: BudgetCompanionAudit | null;
}) {
  const t = useTranslations("pages.budgetContracts");
  const scene = useIntroSceneCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const formatLocale = useFormatLocale();
  const categoryTitle = useContractCategoryTitle();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const person = searchParams.get("person");
  const personFilter = useMemo(
    () => parseHouseholdPersonFilter(person),
    [person],
  );
  const companionDrafts = useMemo(
    () =>
      buildBudgetCompanionNudgeDrafts({
        surface: "contracts",
        scopeKey: overviewScopeKey(personFilter),
        asOf: today,
        today: new Date(`${today}T12:00:00Z`),
        personQuery:
          personFilter.kind === "all"
            ? null
            : serializeHouseholdPersonFilter(personFilter),
        audit: companionAudit,
      }),
    [companionAudit, personFilter, today],
  );
  const openId = searchParams.get("open");
  const [rows, setRows] = useState(initialRows);
  const [editing, setEditing] = useState<HouseholdContractRow | null>(() =>
    openId ? (initialRows.find((row) => row.id === openId) ?? null) : null,
  );
  const [sheetOpen, setSheetOpen] = useState(() =>
    Boolean(openId && initialRows.some((row) => row.id === openId)),
  );
  const [scanning, setScanning] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [sortKey, setSortKey] = useState<ContractTableSortKey>(
    CONTRACT_TABLE_SORT_DEFAULT,
  );
  const [sortDesc, setSortDesc] = useState(false);
  const listView = useSyncExternalStore(
    subscribeContractListView,
    readContractListView,
    () => CONTRACT_LIST_VIEW_DEFAULT,
  );

  function closeSheet() {
    setSheetOpen(false);
    setEditing(null);
    if (!openId) return;
    const next = new URLSearchParams(searchParams.toString());
    next.delete("open");
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
  }

  const suggested = useMemo(
    () => rows.filter((row) => row.status === "suggested"),
    [rows],
  );
  const rejected = useMemo(
    () => rows.filter((row) => row.status === "rejected"),
    [rows],
  );
  const book = useMemo(() => splitContractBookRows(rows), [rows]);
  const reminderSet = useMemo(() => new Set(reminderIds), [reminderIds]);
  const untitledFallback = t("untitled");
  const sortedListed = useMemo(
    () =>
      sortHouseholdContractRows(
        book.listed,
        sortKey,
        sortDesc,
        formatLocale,
        untitledFallback,
      ),
    [book.listed, sortKey, sortDesc, formatLocale, untitledFallback],
  );
  const sortedPaused = useMemo(
    () =>
      sortHouseholdContractRows(
        book.paused,
        sortKey,
        sortDesc,
        formatLocale,
        untitledFallback,
      ),
    [book.paused, sortKey, sortDesc, formatLocale, untitledFallback],
  );
  const sortedEnded = useMemo(
    () =>
      sortHouseholdContractRows(
        book.ended,
        sortKey,
        sortDesc,
        formatLocale,
        untitledFallback,
      ),
    [book.ended, sortKey, sortDesc, formatLocale, untitledFallback],
  );
  const activeRows = useMemo(
    () => rows.filter((row) => row.status === "active"),
    [rows],
  );
  const yearlyPaymentSums = useMemo(
    () => sumYearlyPaymentsByCurrency(activeRows),
    [activeRows],
  );
  const monthlySums = useMemo(
    () => sumActiveMonthlyByCurrency(activeRows),
    [activeRows],
  );
  const nextDebit = useMemo(() => {
    const hit = earliestActiveContractDebit(
      rows,
      today,
      formatLocale,
      untitledFallback,
    );
    if (!hit) return null;
    return {
      name: hit.name,
      dateLabel: formatDateDayShortMonth(hit.date, formatLocale),
    };
  }, [rows, today, formatLocale, untitledFallback]);
  const zeroCurrency =
    rows
      .find((row) => row.currency.trim())
      ?.currency.trim()
      .toUpperCase() || "EUR";
  const canGroupByCategory = contractsHaveMultipleCategories(sortedListed);
  const groupByCategory = listView === "category" && canGroupByCategory;
  const groupedListed = useMemo(
    () =>
      groupByCategory
        ? groupHouseholdContractRowsByCategory(
            sortedListed,
            formatLocale,
            categoryTitle,
          )
        : null,
    [groupByCategory, sortedListed, formatLocale, categoryTitle],
  );
  const isEmpty =
    sortedListed.length === 0 &&
    sortedPaused.length === 0 &&
    sortedEnded.length === 0;
  const actualsHref = person
    ? `/budget/spend?${HOUSEHOLD_PERSON_QUERY}=${encodeURIComponent(person)}`
    : "/budget/spend";

  function toggleSort(key: ContractTableSortKey) {
    toggleTableSort(
      key,
      sortKey,
      sortDesc,
      setSortKey,
      setSortDesc,
      CONTRACT_TABLE_SORT_DEFAULT_DESC,
    );
  }

  async function refresh() {
    const next = await listHouseholdContractsClient(person);
    setRows(next);
    return next;
  }

  useEffect(() => {
    const onChange = () => {
      void listHouseholdContractsClient(person).then(setRows);
    };
    window.addEventListener(LOAN_OBLIGATION_CHANGED_EVENT, onChange);
    return () => {
      window.removeEventListener(LOAN_OBLIGATION_CHANGED_EVENT, onChange);
    };
  }, [person]);

  function openCreate() {
    setInboxOpen(false);
    setEditing(null);
    setSheetOpen(true);
  }

  function openRow(row: HouseholdContractRow) {
    setEditing(row);
    setSheetOpen(true);
  }

  async function runScan() {
    await scanHouseholdContractsClient(person);
    const next = await refresh();
    setInboxOpen(true);
    return next;
  }

  /** ⋮ Scan always scans. Waiting suggestions have their own pill. */
  function handleScanClick() {
    if (scanning) return;
    void withBusy(setScanning, async () => {
      try {
        await runScan();
      } catch (err) {
        toastCaptainError(t("scanError"), err);
      }
    });
  }

  async function applySuggestion(
    id: string,
    action: "confirm" | "split" | "reject" | "restore",
  ) {
    try {
      if (action === "split") {
        await splitHouseholdContractClient(id, person);
      } else {
        const status =
          action === "confirm"
            ? "active"
            : action === "restore"
              ? "suggested"
              : "rejected";
        await patchHouseholdContractClient(id, { status }, person);
      }
      const next = await refresh();
      const stillOpen = next.some(
        (row) => row.status === "suggested" || row.status === "rejected",
      );
      if (!stillOpen) setInboxOpen(false);
    } catch (err) {
      toastCaptainError(t("saveError"), err);
    }
  }

  return (
    <CaptainPageShell
      eyebrow={shell.eyebrow}
      title={shell.title}
      titleBadge={<HouseholdPersonFilterChip />}
      description={shell.description}
      compact
      showDescription
      actions={
        <div className="flex shrink-0 items-center justify-end gap-2">
          {canGroupByCategory ? (
            <BudgetContractsViewToggle
              value={listView}
              onChange={writeContractListView}
              viewAria={t("viewAria")}
              viewList={t("viewList")}
              viewByCategory={t("viewByCategory")}
            />
          ) : null}
          {/* Suggestions waiting: a labelled pill, not a badge on an icon. */}
          {suggested.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={CAPTAIN_HEADER_ACTION_CLASS}
              // Visible word first (label in name), then the count.
              aria-label={`${t("inbox")}, ${t("inboxCount", { count: suggested.length })}`}
              data-testid="contracts-suggested-open"
              onClick={() => setInboxOpen(true)}
            >
              <span className="hidden sm:inline">{t("inbox")}</span>
              <span className="rounded-full bg-[var(--captain-gold)]/15 px-1.5 text-xs font-semibold tabular-nums text-[var(--captain-gold)]">
                {suggested.length}
              </span>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={CAPTAIN_HEADER_ACTION_CLASS}
            aria-label={t("add")}
            title={t("add")}
            data-testid="contracts-add"
            onClick={openCreate}
          >
            <Plus className="size-4 shrink-0" aria-hidden />
            <span className="hidden sm:inline">{t("addShort")}</span>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              type="button"
              aria-label={t("actionsAria")}
              data-testid="contracts-actions-menu"
              disabled={scanning}
              render={<CaptainGhostOverflowButton busy={scanning} />}
            />
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem
                data-testid="contracts-scan"
                disabled={scanning}
                onClick={handleScanClick}
              >
                {scanning ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <ScanSearch className="size-4" aria-hidden />
                )}
                {t("scan")}
              </DropdownMenuItem>
              {/* Only rejected rows left: no pill, so open them from here. */}
              {suggested.length === 0 && rejected.length > 0 ? (
                <DropdownMenuItem
                  data-testid="contracts-inbox-open"
                  onClick={() => setInboxOpen(true)}
                >
                  <Inbox className="size-4" aria-hidden />
                  {t("inbox")}
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      }
    >
      <div className="household-page-calm fleet-stagger">
        {companionDrafts.length > 0 ? (
          <BudgetCompanionNotices
            surface="contracts"
            drafts={companionDrafts}
          />
        ) : null}
        {isEmpty ? null : (
          <BudgetContractsFixedCosts
            monthlySums={monthlySums}
            yearlySums={yearlyPaymentSums}
            activeCount={activeRows.length}
            nextDebit={nextDebit}
            zeroCurrency={zeroCurrency}
          />
        )}
        {reminderIds.length > 0 ? (
          <ContractRenewalNote label={t("noticeSoon")} />
        ) : null}
        {!isEmpty && canGroupByCategory ? (
          <BudgetContractsMobileViewToggle
            value={listView}
            onChange={writeContractListView}
            viewAria={t("viewAria")}
            viewList={t("viewList")}
            viewByCategory={t("viewByCategory")}
          />
        ) : null}

        {isEmpty ? (
          <CaptainEmptyState
            picture={<Illustration name="no-contracts" />}
            title={scene.titles.s5}
            description={scene.bodies.s5}
          >
            <Button
              type="button"
              className={CAPTAIN_EMPTY_BTN_GOLD}
              onClick={openCreate}
            >
              <Plus className="size-4" aria-hidden />
              {t("add")}
            </Button>
            <Link href={actualsHref} className={CAPTAIN_EMPTY_LINK_CLASS}>
              {t("openActuals")}
            </Link>
          </CaptainEmptyState>
        ) : (
          <>
            <BudgetContractsMobileList
              grouped={groupedListed}
              rows={sortedListed}
              pausedRows={sortedPaused}
              endedRows={sortedEnded}
              reminderSet={reminderSet}
              onOpen={openRow}
            />
            <div className="fleet-table-shell fleet-table-shell--calm captain-desktop-only min-w-0 w-full overflow-hidden rounded-none">
              <Table className="w-full min-w-0">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableSortHead
                      label={t("name")}
                      active={sortKey === "name"}
                      desc={sortDesc}
                      onClick={() => toggleSort("name")}
                    />
                    <TableSortHead
                      label={t("lastAmount")}
                      active={sortKey === "lastAmount"}
                      desc={sortDesc}
                      align="right"
                      onClick={() => toggleSort("lastAmount")}
                    />
                  </TableRow>
                </TableHeader>
                {groupedListed ? (
                  groupedListed.map((group, groupIndex) => {
                    const groupLabel = group.category
                      ? categoryTitle(group.category)
                      : t("categoryNone");
                    const groupSums = sumYearlyPaymentsByCurrency(
                      group.rows.filter((r) => r.status === "active"),
                    );
                    return (
                      <TableBody key={group.category ?? "uncategorized"}>
                        {groupIndex > 0 ? (
                          <TableRow
                            className="hover:bg-transparent"
                            aria-hidden
                          >
                            <TableCell
                              colSpan={2}
                              className="h-6 border-0 p-0"
                            />
                          </TableRow>
                        ) : null}
                        <TableRow
                          className="contracts-category-group-header border-b border-border/45"
                          aria-label={t("categoryGroupAria", {
                            category: groupLabel,
                            count: group.rows.length,
                          })}
                        >
                          <TableCell colSpan={2} className="py-3">
                            <div className="flex w-full items-baseline justify-between gap-4">
                              <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">
                                {groupLabel}
                                <span className="ml-2 text-sm font-normal text-muted-foreground">
                                  ·{" "}
                                  {t("categoryGroupCount", {
                                    count: group.rows.length,
                                  })}
                                </span>
                              </h2>
                              <ContractYearlyPaymentSums
                                sums={groupSums}
                                mark={t("perYearMark")}
                                className="shrink-0 text-foreground"
                              />
                            </div>
                          </TableCell>
                        </TableRow>
                        {group.rows.map((row) => (
                          <ContractBookRow
                            key={row.id}
                            row={row}
                            showCategory={false}
                            reminderSoon={reminderSet.has(row.id)}
                            onOpen={openRow}
                          />
                        ))}
                      </TableBody>
                    );
                  })
                ) : (
                  <TableBody>
                    {sortedListed.map((row) => (
                      <ContractBookRow
                        key={row.id}
                        row={row}
                        showCategory
                        reminderSoon={reminderSet.has(row.id)}
                        onOpen={openRow}
                      />
                    ))}
                  </TableBody>
                )}
                <ContractStatusTableSection
                  rows={sortedPaused}
                  heading={t("pausedSection")}
                  headingId="contracts-paused-heading-desktop"
                  reminderSet={reminderSet}
                  onOpen={openRow}
                />
                <ContractStatusTableSection
                  rows={sortedEnded}
                  heading={t("endedSection")}
                  headingId="contracts-ended-heading-desktop"
                  reminderSet={reminderSet}
                  onOpen={openRow}
                />
                {yearlyPaymentSums.length > 0 ? (
                  <TableFooter className="bg-transparent">
                    <TableRow className="border-t border-border/50 bg-muted/12 hover:bg-muted/12">
                      <TableCell
                        colSpan={2}
                        className={cn(
                          CONTRACT_ROW_CELL,
                          "captain-type-meta font-medium text-muted-foreground",
                        )}
                      >
                        <div className="flex min-w-0 items-baseline justify-between gap-3">
                          <span>
                            <span className="sr-only">
                              {t("yearlyPaymentSumAria")}.{" "}
                            </span>
                            {t("activeSum")}
                          </span>
                          <ContractYearlyPaymentSums
                            sums={yearlyPaymentSums}
                            mark={t("perYearMark")}
                            className="shrink-0 text-foreground"
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                ) : null}
              </Table>
            </div>
            {sortedPaused.length > 0 || sortedEnded.length > 0 ? (
              <div className="space-y-2">
                {sortedPaused.length > 0 ? (
                  <p className="captain-type-meta text-pretty text-muted-foreground">
                    {t("pausedFootnote")}
                  </p>
                ) : null}
                {sortedEnded.length > 0 ? (
                  <p className="captain-type-meta text-pretty text-muted-foreground">
                    {t("endedFootnote")}
                  </p>
                ) : null}
              </div>
            ) : null}
          </>
        )}

        <div className="border-t border-border/20 pt-1">
          <CaptainHelpTopicLink
            href={CONTRACT_HELP_HREF}
            label={t("help")}
            ariaLabel={t("helpAria")}
          />
        </div>
      </div>

      <BudgetContractsInboxSheet
        open={inboxOpen}
        rows={suggested}
        rejectedRows={rejected}
        scanning={scanning}
        onOpenChange={setInboxOpen}
        onScan={() => {
          void withBusy(setScanning, async () => {
            try {
              await runScan();
            } catch (err) {
              toastCaptainError(t("scanError"), err);
            }
          });
        }}
        onConfirm={(id) => {
          void applySuggestion(id, "confirm");
        }}
        onSplit={(id) => {
          void applySuggestion(id, "split");
        }}
        onReject={(id) => {
          void applySuggestion(id, "reject");
        }}
        onRestore={(id) => {
          void applySuggestion(id, "restore");
        }}
      />

      <BudgetContractsFormSheet
        open={sheetOpen}
        row={editing}
        onOpenChange={(open) => {
          if (open) setSheetOpen(true);
          else closeSheet();
        }}
        onSaved={async (input, options) => {
          try {
            let saved: HouseholdContractRow;
            if (editing) {
              saved = await patchHouseholdContractClient(
                editing.id,
                input,
                person,
              );
            } else {
              const { status: _status, ...createInput } = input;
              saved = await createHouseholdContractClient(
                { ...createInput, displayName: input.displayName },
                person,
              );
            }
            await refresh();
            if (options?.keepOpen) setEditing(saved);
            else closeSheet();
            toast.success(t("saved"));
            return saved;
          } catch (err) {
            toastCaptainError(t("saveError"), err);
            return undefined;
          }
        }}
        onSplitAmount={async (created) => {
          await refresh();
          setEditing(created);
        }}
        onDeleted={
          editing
            ? async () => {
                try {
                  await deleteHouseholdContractClient(editing.id, person);
                  await refresh();
                  closeSheet();
                } catch (err) {
                  toastCaptainError(t("saveError"), err);
                }
              }
            : undefined
        }
      />
    </CaptainPageShell>
  );
}
