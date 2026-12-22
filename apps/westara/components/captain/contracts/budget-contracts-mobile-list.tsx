"use client";

import { useTranslations } from "next-intl";

import { AmountDisplay } from "@/components/ui/amount-display";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { useContractCategoryTitle } from "@/hooks/use-contract-category-title";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { contractPhoneRowDebit } from "@/lib/captain/contracts/contracts-committed-shared";
import {
  contractLastDebitIso,
  contractShowsPriceIncreaseBadge,
} from "@/lib/captain/contracts/contracts-row-flags-shared";
import {
  type HouseholdContractRow,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";
import {
  type ContractCategoryGroup,
  contractListSubtitle,
  sumYearlyPaymentsByCurrency,
  type YearlyPaymentCurrencySum,
} from "@/lib/captain/contracts/contracts-table-shared";
import {
  formatDate,
  formatDateDayShortMonth,
  formatMoney,
} from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

const CONTRACT_SECTION_LABEL =
  "captain-type-label uppercase tracking-[0.12em] text-muted-foreground";

function ContractYearlySums({
  sums,
  size = "md",
  className,
}: {
  sums: YearlyPaymentCurrencySum[];
  size?: "md" | "lg";
  className?: string;
}) {
  if (sums.length === 0) return null;
  return (
    <span
      className={cn(
        "inline-flex items-end justify-end",
        sums.length === 1 ? "min-h-6 items-center" : "flex-col gap-0.5",
      )}
    >
      {sums.map((item) => (
        <AmountDisplay
          key={item.currency}
          value={item.total}
          currency={item.currency}
          size={size}
          signed={false}
          className={className}
        />
      ))}
    </span>
  );
}

function ContractMobileRow({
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
  const debit = contractPhoneRowDebit({
    cadence: row.cadence,
    lastSeenBase: row.lastAmount,
    monthlyEquivalentBase: row.monthlyEquivalent,
  });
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
  const noticeDate = row.noticeBy
    ? formatDate(row.noticeBy, formatLocale)
    : null;

  return (
    <li>
      <div
        className={cn(
          "fleet-mobile-row relative",
          quiet && "text-muted-foreground",
        )}
      >
        <button
          type="button"
          onClick={() => onOpen(row)}
          className="captain-focus-ring captain-touch absolute inset-0 z-0 min-h-11 rounded-[inherit]"
          aria-label={subtitle ? `${title}, ${subtitle}` : title}
        />
        <div className="pointer-events-none relative z-10 flex min-h-11 min-w-0 items-start gap-2.5 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <p
              className={cn(
                "line-clamp-2 min-w-0 text-base leading-snug [hyphens:auto] [overflow-wrap:anywhere]",
                quiet ? "font-normal" : "font-semibold",
              )}
            >
              {title}
              {showPriceBadge ? (
                <span className="ml-1.5 inline-flex shrink-0 items-center rounded-full bg-muted px-1.5 py-0.5 text-[var(--captain-gold)] captain-type-meta">
                  {t("priceIncreaseBadge")}
                </span>
              ) : null}
            </p>
            {subtitle || (reminderSoon && noticeDate) ? (
              <p className="captain-type-meta mt-0.5 min-w-0 text-muted-foreground">
                {subtitle ? <FormattedNumericText text={subtitle} /> : null}
                {reminderSoon && noticeDate ? (
                  <span className="ml-1.5 inline-flex items-center rounded-full bg-[color-mix(in_srgb,var(--captain-gold)_14%,transparent)] px-1.5 py-0.5 text-[var(--captain-gold)]">
                    {t("noticeSoonChip")}
                    {" · "}
                    <FormattedNumericText text={noticeDate} />
                  </span>
                ) : null}
              </p>
            ) : null}
          </div>
          {debit != null ? (
            <div className="shrink-0 text-right">
              <AmountDisplay
                value={debit}
                currency={row.currency}
                size="lg"
                signed={false}
                className={cn(
                  quiet
                    ? "font-normal text-muted-foreground"
                    : "font-semibold text-foreground",
                )}
              />
              <p className="captain-type-meta text-muted-foreground">
                {t(`cadences.${row.cadence}`)}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export function BudgetContractsFixedCosts({
  monthlySums,
  yearlySums,
  activeCount,
  nextDebit,
  zeroCurrency,
}: {
  monthlySums: YearlyPaymentCurrencySum[];
  yearlySums: YearlyPaymentCurrencySum[];
  activeCount: number;
  nextDebit: { name: string; dateLabel: string } | null;
  zeroCurrency: string;
}) {
  const t = useTranslations("pages.budgetContracts");
  const formatLocale = useFormatLocale();
  const shownMonthly =
    monthlySums.length > 0
      ? monthlySums
      : [{ currency: zeroCurrency, total: 0 }];
  const metaParts = [
    ...yearlySums.map((item) =>
      t("fixedCostsPerYear", {
        amount: formatMoney(item.total, item.currency, true, formatLocale),
      }),
    ),
    t("fixedCostsActiveCount", { count: activeCount }),
  ];

  return (
    <section
      className="rounded-xl border border-border/45 px-4 py-3.5"
      aria-labelledby="contracts-fixed-costs"
      data-testid="contracts-fixed-costs"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 id="contracts-fixed-costs" className={CONTRACT_SECTION_LABEL}>
            {t("fixedCostsLabel")}
          </h2>
          <div className="mt-1.5 flex flex-col">
            {shownMonthly.map((item) => (
              <AmountDisplay
                key={item.currency}
                value={item.total}
                currency={item.currency}
                size="lg"
                signed={false}
                surface="hero"
                className="text-xl font-semibold text-foreground sm:text-2xl"
              />
            ))}
          </div>
          <p className="captain-type-meta mt-1.5 text-pretty text-muted-foreground">
            <FormattedNumericText text={metaParts.join(" · ")} />
          </p>
        </div>
        {nextDebit ? (
          <p className="min-w-0 sm:max-w-[16rem] sm:text-right">
            <span className={CONTRACT_SECTION_LABEL}>
              {t("fixedCostsNextDebitLabel")}
            </span>
            <span className="mt-1 block truncate text-sm font-medium text-foreground">
              {nextDebit.name}
            </span>
            <span className="captain-type-meta text-muted-foreground">
              <FormattedNumericText text={nextDebit.dateLabel} />
            </span>
          </p>
        ) : null}
      </div>
    </section>
  );
}

function ContractStatusBlock({
  rows,
  heading,
  headingId,
  testId,
  reminderSet,
  onOpen,
}: {
  rows: HouseholdContractRow[];
  heading: string;
  headingId: string;
  testId: string;
  reminderSet: Set<string>;
  onOpen: (row: HouseholdContractRow) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby={headingId} data-testid={testId}>
      <h2 id={headingId} className={cn(CONTRACT_SECTION_LABEL, "mb-2")}>
        {heading}
      </h2>
      <ul className="fleet-stagger fleet-mobile-tile-list">
        {rows.map((row) => (
          <ContractMobileRow
            key={row.id}
            row={row}
            showCategory
            reminderSoon={reminderSet.has(row.id)}
            onOpen={onOpen}
          />
        ))}
      </ul>
    </section>
  );
}

export function BudgetContractsMobileList({
  grouped,
  rows,
  pausedRows,
  endedRows,
  reminderSet,
  onOpen,
}: {
  grouped: ContractCategoryGroup<HouseholdContractRow>[] | null;
  rows: HouseholdContractRow[];
  pausedRows: HouseholdContractRow[];
  endedRows: HouseholdContractRow[];
  reminderSet: Set<string>;
  onOpen: (row: HouseholdContractRow) => void;
}) {
  const t = useTranslations("pages.budgetContracts");
  const categoryTitle = useContractCategoryTitle();

  return (
    <div
      className="captain-mobile-only space-y-5"
      data-testid="contracts-mobile-list"
    >
      {grouped ? (
        grouped.map((group) => {
          const groupLabel = group.category
            ? categoryTitle(group.category)
            : t("categoryNone");
          const groupSums = sumYearlyPaymentsByCurrency(
            group.rows.filter((r) => r.status === "active"),
          );
          return (
            <section
              key={group.category ?? "uncategorized"}
              aria-label={t("categoryGroupAria", {
                category: groupLabel,
                count: group.rows.length,
              })}
            >
              <header className="mb-2 flex min-w-0 items-baseline justify-between gap-3">
                <h2 className="min-w-0 truncate text-base font-semibold leading-6 tracking-tight text-foreground">
                  {groupLabel}
                </h2>
                <span className="flex shrink-0 items-baseline gap-2">
                  <span className="captain-type-meta text-muted-foreground">
                    {t("categoryGroupCount", {
                      count: group.rows.length,
                    })}
                  </span>
                  <span className="inline-flex flex-col items-end">
                    <ContractYearlySums
                      sums={groupSums}
                      size="lg"
                      className="text-foreground"
                    />
                    <span className="captain-type-meta text-muted-foreground">
                      {t("perYearMark")}
                    </span>
                  </span>
                </span>
              </header>
              <ul
                className="fleet-stagger fleet-mobile-tile-list"
                aria-label={groupLabel}
              >
                {group.rows.map((row) => (
                  <ContractMobileRow
                    key={row.id}
                    row={row}
                    showCategory={false}
                    reminderSoon={reminderSet.has(row.id)}
                    onOpen={onOpen}
                  />
                ))}
              </ul>
            </section>
          );
        })
      ) : rows.length > 0 ? (
        <ul
          className="fleet-stagger fleet-mobile-tile-list"
          aria-label={t("title")}
        >
          {rows.map((row) => (
            <ContractMobileRow
              key={row.id}
              row={row}
              showCategory
              reminderSoon={reminderSet.has(row.id)}
              onOpen={onOpen}
            />
          ))}
        </ul>
      ) : null}
      <ContractStatusBlock
        rows={pausedRows}
        heading={t("pausedSection")}
        headingId="contracts-paused-heading-mobile"
        testId="contracts-paused"
        reminderSet={reminderSet}
        onOpen={onOpen}
      />
      <ContractStatusBlock
        rows={endedRows}
        heading={t("endedSection")}
        headingId="contracts-ended-heading-mobile"
        testId="contracts-ended"
        reminderSet={reminderSet}
        onOpen={onOpen}
      />
    </div>
  );
}
