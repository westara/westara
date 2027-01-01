"use client";

import {
  ArrowDownUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Search,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { BudgetCategoryIcon } from "@/components/captain/budget/budget-category-icon";
import {
  type CaptainActiveFilter,
  CaptainActiveFilterChips,
  CaptainFilterBar,
  CaptainFilterSearch,
  CaptainFiltersSplitPill,
  CaptainFiltersTriggerLabel,
  captainFiltersTriggerClass,
  useCaptainFiltersTriggerAria,
} from "@/components/captain/captain-filter-bar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { CaptainSearchCompositionProps } from "@/hooks/use-captain-search-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { BUDGET_ACTUALS_CATEGORY_ICON_STYLE } from "@/lib/captain/budget/budget-category-icons-shared";
import {
  categorySearchSynonyms,
  rankCategorySearch,
} from "@/lib/captain/budget/budget-category-picker-shared";
import {
  type BudgetRulesListFilter,
  type BudgetRulesListSort,
  reconcileBudgetRulesCategoryFilter,
} from "@/lib/captain/budget/budget-rules-filter-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import { cn } from "@/lib/utils";

type ListCopy = {
  showingCount: (visible: number, total: number) => string;
  filtersAria: string;
  searchLabel: string;
  searchPlaceholder: string;
  searchClearAria: string;
  flowAria: string;
  flowAll: string;
  flowExpense: string;
  flowIncome: string;
  sortAria: string;
  sortButtonAria: (label: string) => string;
  sortLastApplied: string;
  sortPayee: string;
  sortCategory: string;
  sortMatches: string;
  sortNotApplied: string;
  typeTitle: string;
  categoryTitle: string;
  categoryAny: string;
  categorySearch: string;
  categoryNoneFound: string;
  categoryBack: string;
  showOnlyTitle: string;
  filtersDone: string;
  chipLabel: (facet: string, value: string) => string;
};

/** One "Show only" choice: a quick chip filter or overlapping patterns. */
export type BudgetRulesShowOnlyOption = {
  id: string;
  label: string;
  count: number;
};

type MenuSort = Exclude<BudgetRulesListSort, "priority">;

const SORTS: MenuSort[] = [
  "category",
  "lastApplied",
  "payee",
  "matches",
  "notApplied",
];

const ROW_CLASS =
  "captain-touch flex min-h-11 w-full items-center gap-3 rounded-md px-2.5 text-left text-sm text-foreground transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40 sm:min-h-10";

const SECTION_LABEL_CLASS = "px-2.5 text-xs font-medium text-muted-foreground";

export function BudgetRulesListToolbar({
  listCopy,
  categoryLabel,
  rules,
  visibleCount,
  totalCount,
  hasActiveFilters,
  listFilter,
  searchComposition,
  setListFilter,
  listSort,
  setListSort,
  activeListFilter,
  categoryOptions,
  categoryCountMap,
  showOnly,
  showOnlyOptions,
  onShowOnlyChange,
  clearFilters,
  rulesCountLabel,
}: {
  listCopy: ListCopy;
  categoryLabel: (category: string) => string;
  rules: BudgetRuleRow[];
  visibleCount: number;
  totalCount: number;
  hasActiveFilters: boolean;
  listFilter: BudgetRulesListFilter;
  searchComposition?: CaptainSearchCompositionProps;
  setListFilter: (
    value:
      | BudgetRulesListFilter
      | ((prev: BudgetRulesListFilter) => BudgetRulesListFilter),
  ) => void;
  listSort: BudgetRulesListSort;
  setListSort: (value: BudgetRulesListSort) => void;
  activeListFilter: BudgetRulesListFilter;
  categoryOptions: string[];
  categoryCountMap: Map<string, number>;
  /** The one "Show only" choice that is on, or null. */
  showOnly: string | null;
  showOnlyOptions: BudgetRulesShowOnlyOption[];
  onShowOnlyChange: (id: string | null) => void;
  /** Clears type, category and "Show only"; the sort stays. */
  clearFilters: () => void;
  rulesCountLabel: string;
}) {
  const isMobile = useIsMobile();
  const tFilters = useTranslations("common.filters");
  const [open, setOpen] = useState(false);

  const sortLabels: Record<MenuSort, string> = {
    category: listCopy.sortCategory,
    lastApplied: listCopy.sortLastApplied,
    payee: listCopy.sortPayee,
    matches: listCopy.sortMatches,
    notApplied: listCopy.sortNotApplied,
  };
  // "priority" is the manual drag order, not a menu choice: show it as Category.
  const currentSort: MenuSort = listSort === "priority" ? "category" : listSort;

  // What is on, as removable chips; their number is the Filters count.
  const activeChips: CaptainActiveFilter[] = [];
  if (activeListFilter.flow !== "all") {
    activeChips.push({
      key: "flow",
      label: listCopy.chipLabel(
        listCopy.typeTitle,
        activeListFilter.flow === "income"
          ? listCopy.flowIncome
          : listCopy.flowExpense,
      ),
      onRemove: () =>
        setListFilter((prev) =>
          reconcileBudgetRulesCategoryFilter(rules, { ...prev, flow: "all" }),
        ),
    });
  }
  if (activeListFilter.category != null) {
    activeChips.push({
      key: "category",
      label: listCopy.chipLabel(
        listCopy.categoryTitle,
        categoryLabel(activeListFilter.category),
      ),
      onRemove: () => setListFilter((prev) => ({ ...prev, category: null })),
    });
  }
  const showOnlyActive = showOnlyOptions.find((item) => item.id === showOnly);
  if (showOnlyActive) {
    activeChips.push({
      key: "showOnly",
      label: listCopy.chipLabel(listCopy.showOnlyTitle, showOnlyActive.label),
      onRemove: () => onShowOnlyChange(null),
    });
  }

  const filtersTriggerAria = useCaptainFiltersTriggerAria(activeChips.length);
  const triggerClass = captainFiltersTriggerClass(activeChips.length, {
    split: true,
  });
  const triggerLabel = (
    <CaptainFiltersTriggerLabel activeCount={activeChips.length} />
  );

  const panel = (
    <BudgetRulesFiltersPanel
      listCopy={listCopy}
      categoryLabel={categoryLabel}
      rules={rules}
      activeListFilter={activeListFilter}
      setListFilter={setListFilter}
      categoryOptions={categoryOptions}
      categoryCountMap={categoryCountMap}
      showOnly={showOnly}
      showOnlyOptions={showOnlyOptions}
      onShowOnlyChange={onShowOnlyChange}
      footer={
        <div className="flex items-center justify-between gap-3 border-t border-border/50 px-4 py-3">
          <button
            type="button"
            className="captain-touch min-h-9 px-1 text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-40 disabled:hover:no-underline"
            disabled={activeChips.length === 0}
            onClick={clearFilters}
          >
            {tFilters("clear")}
          </button>
          {isMobile ? (
            <Button
              type="button"
              className="captain-button-gold captain-touch h-11 flex-1"
              onClick={() => setOpen(false)}
            >
              {listCopy.filtersDone} ·{" "}
              {listCopy.showingCount(visibleCount, totalCount)}
            </Button>
          ) : (
            <p
              className="captain-type-meta tabular-nums text-muted-foreground"
              aria-live="polite"
            >
              {listCopy.showingCount(visibleCount, totalCount)}
            </p>
          )}
        </div>
      }
    />
  );

  return (
    <div className="budget-toolbar-row flex flex-col gap-3">
      {/* The count is the list's heading; what a rule does lives in Help. */}
      <h2 className="min-w-0 text-base font-semibold leading-6 text-foreground md:text-sm md:leading-5">
        {hasActiveFilters || visibleCount !== totalCount
          ? listCopy.showingCount(visibleCount, totalCount)
          : rulesCountLabel}
      </h2>
      <CaptainFilterBar
        search={
          <CaptainFilterSearch
            id="budget-rules-search"
            label={listCopy.searchLabel}
            placeholder={listCopy.searchPlaceholder}
            value={listFilter.query}
            onValueChange={(query) =>
              setListFilter((prev) => ({ ...prev, query }))
            }
            clearAria={listCopy.searchClearAria}
            inputProps={searchComposition}
          />
        }
        filters={
          <>
            {/* Sort orders the list and never hides a rule, so it is not a filter. */}
            <DropdownMenu>
              <DropdownMenuTrigger
                type="button"
                className={captainFiltersTriggerClass(0)}
                aria-label={listCopy.sortButtonAria(sortLabels[currentSort])}
                data-testid="budget-rules-sort-open"
              >
                <ArrowDownUp className="size-4 shrink-0" aria-hidden />
                <span className="hidden max-w-[9rem] truncate sm:inline">
                  {sortLabels[currentSort]}
                </span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[13rem]">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>{listCopy.sortAria}</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={currentSort}
                    onValueChange={(value) =>
                      setListSort(value as BudgetRulesListSort)
                    }
                  >
                    {SORTS.map((sort) => (
                      <DropdownMenuRadioItem key={sort} value={sort}>
                        {sortLabels[sort]}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            {isMobile ? (
              <>
                <CaptainFiltersSplitPill
                  activeCount={activeChips.length}
                  onClear={clearFilters}
                >
                  <button
                    type="button"
                    className={triggerClass}
                    aria-label={filtersTriggerAria}
                    aria-haspopup="dialog"
                    data-testid="budget-rules-filters-open"
                    onClick={() => setOpen(true)}
                  >
                    {triggerLabel}
                  </button>
                </CaptainFiltersSplitPill>
                <Sheet open={open} onOpenChange={setOpen}>
                  <SheetContent
                    side="bottom"
                    dismiss="drag"
                    className="max-h-[85dvh] gap-0 rounded-t-2xl p-0"
                  >
                    <SheetHeader className="px-4 pt-4 pb-1">
                      <SheetTitle>{tFilters("bar")}</SheetTitle>
                    </SheetHeader>
                    {panel}
                  </SheetContent>
                </Sheet>
              </>
            ) : (
              <CaptainFiltersSplitPill
                activeCount={activeChips.length}
                onClear={clearFilters}
              >
                <Popover open={open} onOpenChange={setOpen}>
                  <PopoverTrigger
                    className={triggerClass}
                    aria-label={filtersTriggerAria}
                    data-testid="budget-rules-filters-open"
                  >
                    {triggerLabel}
                  </PopoverTrigger>
                  <PopoverContent
                    align="end"
                    sideOffset={8}
                    className="w-[min(22rem,calc(100vw-2rem))] gap-0 rounded-xl border-border/70 bg-popover p-0 shadow-lg"
                  >
                    {panel}
                  </PopoverContent>
                </Popover>
              </CaptainFiltersSplitPill>
            )}
          </>
        }
      />
      <CaptainActiveFilterChips
        filters={activeChips}
        onClearAll={clearFilters}
      />
    </div>
  );
}

/**
 * Type, Category and "Show only" as rows of one height. Category opens a
 * searchable list in place; changes apply at once and the footer counts.
 */
function BudgetRulesFiltersPanel({
  listCopy,
  categoryLabel,
  rules,
  activeListFilter,
  setListFilter,
  categoryOptions,
  categoryCountMap,
  showOnly,
  showOnlyOptions,
  onShowOnlyChange,
  footer,
}: {
  listCopy: ListCopy;
  categoryLabel: (category: string) => string;
  rules: BudgetRuleRow[];
  activeListFilter: BudgetRulesListFilter;
  setListFilter: (
    value:
      | BudgetRulesListFilter
      | ((prev: BudgetRulesListFilter) => BudgetRulesListFilter),
  ) => void;
  categoryOptions: string[];
  categoryCountMap: Map<string, number>;
  showOnly: string | null;
  showOnlyOptions: BudgetRulesShowOnlyOption[];
  onShowOnlyChange: (id: string | null) => void;
  footer: ReactNode;
}) {
  const [view, setView] = useState<"main" | "category">("main");
  const [categoryQuery, setCategoryQuery] = useState("");

  if (view === "category") {
    const q = categoryQuery.trim();
    const shown = rankCategorySearch(q, categoryOptions, (category) => ({
      name: categoryLabel(category),
      synonyms: categorySearchSynonyms(category),
      group: "",
    }));
    const pick = (category: string | null) => {
      setListFilter((prev) => ({ ...prev, category }));
      setCategoryQuery("");
      setView("main");
    };
    return (
      <section
        id="budget-rules-filters-panel"
        aria-label={listCopy.categoryTitle}
        className="flex min-h-0 flex-col"
      >
        <div className="flex items-center gap-1 px-2 pt-2">
          <button
            type="button"
            className="captain-touch inline-flex min-h-10 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40"
            onClick={() => {
              setCategoryQuery("");
              setView("main");
            }}
          >
            <ChevronLeft className="size-4" aria-hidden />
            {listCopy.categoryBack}
          </button>
        </div>
        <div className="relative px-3 pt-1 pb-2">
          <Search
            className="pointer-events-none absolute left-6 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/55"
            aria-hidden
          />
          <input
            type="search"
            // biome-ignore lint/a11y/noAutofocus: the list opened to type in it
            autoFocus
            value={categoryQuery}
            onChange={(event) => setCategoryQuery(event.target.value)}
            placeholder={listCopy.categorySearch}
            aria-label={listCopy.categorySearch}
            className="captain-input h-10 min-h-10 w-full border-border/45 bg-transparent pl-9 shadow-none placeholder:text-muted-foreground/45"
          />
        </div>
        <ul className="max-h-[min(20rem,50dvh)] list-none overflow-y-auto px-1.5 pb-2">
          {!q ? (
            <li>
              <button
                type="button"
                className={ROW_CLASS}
                aria-pressed={activeListFilter.category == null}
                onClick={() => pick(null)}
              >
                <span className="flex-1">{listCopy.categoryAny}</span>
                {activeListFilter.category == null ? (
                  <Check
                    className="size-4 text-[var(--captain-gold)]"
                    aria-hidden
                  />
                ) : null}
              </button>
            </li>
          ) : null}
          {shown.map((category) => {
            const on = activeListFilter.category === category;
            return (
              <li key={category}>
                <button
                  type="button"
                  className={ROW_CLASS}
                  aria-pressed={on}
                  onClick={() => pick(category)}
                >
                  <BudgetCategoryIcon
                    category={category}
                    style={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
                    className="size-4 shrink-0"
                  />
                  <span className="min-w-0 flex-1 truncate" translate="no">
                    {categoryLabel(category)}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {categoryCountMap.get(category) ?? 0}
                  </span>
                  {on ? (
                    <Check
                      className="size-4 text-[var(--captain-gold)]"
                      aria-hidden
                    />
                  ) : (
                    <span className="size-4" aria-hidden />
                  )}
                </button>
              </li>
            );
          })}
          {shown.length === 0 ? (
            <li className="px-2.5 py-3 text-sm text-muted-foreground">
              {listCopy.categoryNoneFound}
            </li>
          ) : null}
        </ul>
      </section>
    );
  }

  return (
    <section
      id="budget-rules-filters-panel"
      aria-label={listCopy.filtersAria}
      className="flex min-h-0 flex-col"
    >
      <div className="min-h-0 space-y-4 overflow-y-auto px-1.5 pt-3 pb-3">
        <div className="space-y-1.5 px-1">
          <p className={cn(SECTION_LABEL_CLASS, "px-1.5")}>
            {listCopy.typeTitle}
          </p>
          <SegmentedControl
            aria-label={listCopy.flowAria}
            className="budget-rules-type-switch w-full"
            value={activeListFilter.flow}
            onChange={(flow) =>
              setListFilter((prev) =>
                reconcileBudgetRulesCategoryFilter(rules, { ...prev, flow }),
              )
            }
            options={[
              { value: "all", label: listCopy.flowAll },
              { value: "expense", label: listCopy.flowExpense },
              { value: "income", label: listCopy.flowIncome },
            ]}
          />
        </div>

        {categoryOptions.length > 0 ? (
          <div className="space-y-0.5">
            <p className={SECTION_LABEL_CLASS}>{listCopy.categoryTitle}</p>
            <button
              type="button"
              className={ROW_CLASS}
              onClick={() => setView("category")}
              data-testid="budget-rules-category-open"
            >
              {activeListFilter.category != null ? (
                <BudgetCategoryIcon
                  category={activeListFilter.category}
                  style={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
                  className="size-4 shrink-0"
                />
              ) : null}
              <span className="min-w-0 flex-1 truncate" translate="no">
                {activeListFilter.category != null
                  ? categoryLabel(activeListFilter.category)
                  : listCopy.categoryAny}
              </span>
              <ChevronRight
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden
              />
            </button>
          </div>
        ) : null}

        {showOnlyOptions.length > 0 ? (
          <fieldset className="space-y-0.5 border-0 p-0">
            <legend className={cn(SECTION_LABEL_CLASS, "mb-0.5")}>
              {listCopy.showOnlyTitle}
            </legend>
            {showOnlyOptions.map((item) => {
              const on = showOnly === item.id;
              return (
                <label
                  key={item.id}
                  className={cn(ROW_CLASS, "cursor-pointer")}
                >
                  <input
                    type="checkbox"
                    className="peer sr-only"
                    checked={on}
                    onChange={() => onShowOnlyChange(on ? null : item.id)}
                  />
                  <span
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--captain-gold)]/40",
                      on
                        ? "border-[var(--captain-gold)] bg-[var(--captain-gold)] text-[var(--captain-on-gold,#111)]"
                        : "border-border",
                    )}
                    aria-hidden
                  >
                    {on ? <Check className="size-3" strokeWidth={3} /> : null}
                  </span>
                  <span className="min-w-0 flex-1">{item.label}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {item.count}
                  </span>
                </label>
              );
            })}
          </fieldset>
        ) : null}
      </div>
      {footer}
    </section>
  );
}
