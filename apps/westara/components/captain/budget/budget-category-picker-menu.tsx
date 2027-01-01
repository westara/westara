"use client";

import { Check, Search, X } from "lucide-react";
import { type KeyboardEvent, type Ref, useEffect } from "react";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { Input } from "@/components/ui/input";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import type {
  CategoryPickerModel,
  CategoryPickerSection,
} from "@/lib/captain/budget/budget-category-picker-shared";
import { cn } from "@/lib/utils";

export type BudgetCategoryPickerLabels = {
  searchPlaceholder: string;
  searchAria: string;
  suggestion: string;
  empty: string;
  clear: string;
};

type BudgetCategoryPickerMenuProps = {
  listId: string;
  query: string;
  onQueryChange: (query: string) => void;
  model: CategoryPickerModel;
  activeIndex: number;
  selectedValue: string;
  labels: BudgetCategoryPickerLabels;
  listLabel: string;
  inputRef?: Ref<HTMLInputElement>;
  onHighlight: (index: number) => void;
  onSelect: (value: string) => void;
  onInputKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  compact?: boolean;
  flow?: BudgetFlow;
};

export function BudgetCategoryPickerMenu({
  listId,
  query,
  onQueryChange,
  model,
  activeIndex,
  selectedValue,
  labels,
  listLabel,
  inputRef,
  onHighlight,
  onSelect,
  onInputKeyDown,
  compact = false,
  flow,
}: BudgetCategoryPickerMenuProps) {
  const activeId =
    model.rows.length > 0 ? optionDomId(listId, activeIndex) : undefined;

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new search starts at its best match, also when the first row stays the active one
  useEffect(() => {
    if (!activeId) return;
    document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId, query]);

  let cursor = 0;

  return (
    <div className="flex min-h-0 flex-col">
      <div className="relative shrink-0 border-b border-border/50 p-2">
        <Search
          className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          ref={inputRef}
          type="text"
          role="combobox"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={onInputKeyDown}
          placeholder={labels.searchPlaceholder}
          autoFocus
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label={labels.searchAria}
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          className={cn(
            "captain-input pl-9",
            query.trim() ? "pr-10" : "pr-3",
            compact ? "h-11 text-sm" : "h-12 text-base",
          )}
          data-testid="budget-category-search"
        />
        {query.trim() ? (
          <button
            type="button"
            className="captain-focus-ring absolute top-1/2 right-3 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
            aria-label={labels.clear}
            onClick={() => onQueryChange("")}
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
      <div
        id={listId}
        role="listbox"
        aria-label={listLabel}
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-1",
          compact ? "max-h-72" : "max-h-[min(52dvh,24rem)]",
        )}
      >
        {model.rows.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">
            {labels.empty}
          </p>
        ) : (
          model.sections.map((section) => {
            const block = (
              <SectionBlock
                key={sectionKey(section, cursor)}
                section={section}
                listId={listId}
                startIndex={cursor}
                activeIndex={activeIndex}
                selectedValue={selectedValue}
                suggestionLabel={labels.suggestion}
                compact={compact}
                flow={flow}
                onHighlight={onHighlight}
                onSelect={onSelect}
              />
            );
            cursor += sectionLength(section);
            return block;
          })
        )}
      </div>
    </div>
  );
}

function SectionBlock({
  section,
  listId,
  startIndex,
  activeIndex,
  selectedValue,
  suggestionLabel,
  compact,
  flow,
  onHighlight,
  onSelect,
}: {
  section: CategoryPickerSection;
  listId: string;
  startIndex: number;
  activeIndex: number;
  selectedValue: string;
  suggestionLabel: string;
  compact: boolean;
  flow?: BudgetFlow;
  onHighlight: (index: number) => void;
  onSelect: (value: string) => void;
}) {
  if (section.kind === "suggestion") {
    return (
      <PickerOption
        row={section.row}
        listId={listId}
        index={startIndex}
        active={activeIndex === startIndex}
        selected={selectedValue === section.row.value}
        suggestionLabel={suggestionLabel}
        compact={compact}
        flow={flow}
        onHighlight={onHighlight}
        onSelect={onSelect}
      />
    );
  }

  const labelled = section.kind === "recent" || section.kind === "group";
  const rows = section.rows;
  const body = rows.map((row, offset) => {
    const index = startIndex + offset;
    return (
      <PickerOption
        key={row.key}
        row={row}
        listId={listId}
        index={index}
        active={activeIndex === index}
        selected={selectedValue === row.value}
        suggestionLabel={suggestionLabel}
        compact={compact}
        flow={flow}
        onHighlight={onHighlight}
        onSelect={onSelect}
      />
    );
  });

  if (!labelled) return <div role="presentation">{body}</div>;

  return (
    <>
      {/* biome-ignore lint/a11y/useSemanticElements: listbox groups use role=group so options stay owned by the listbox */}
      <div role="group" aria-label={section.label}>
        <p
          className="px-2.5 pt-2 pb-0.5 captain-type-meta font-medium text-muted-foreground first:pt-1"
          aria-hidden
        >
          {section.label}
        </p>
        {body}
      </div>
    </>
  );
}

function PickerOption({
  row,
  listId,
  index,
  active,
  selected,
  suggestionLabel,
  compact,
  flow,
  onHighlight,
  onSelect,
}: {
  row: CategoryPickerModel["rows"][number];
  listId: string;
  index: number;
  active: boolean;
  selected: boolean;
  suggestionLabel: string;
  compact: boolean;
  flow?: BudgetFlow;
  onHighlight: (index: number) => void;
  onSelect: (value: string) => void;
}) {
  return (
    <button
      id={optionDomId(listId, index)}
      type="button"
      role="option"
      aria-selected={selected}
      data-value={row.value}
      className={cn(
        "flex w-full items-start justify-between gap-2 rounded-md px-2.5 text-left",
        compact ? "py-2" : "min-h-11 py-2.5",
        "hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35",
        active && "bg-muted/50",
        selected && !active && "bg-[var(--captain-gold)]/[0.06]",
      )}
      onMouseEnter={() => {
        if (compact) onHighlight(index);
      }}
      onClick={() => onSelect(row.value)}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        {row.icon ? (
          <BudgetCategoryTile category={row.value} flow={flow} />
        ) : null}
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span
              className={cn(
                "min-w-0 truncate font-medium text-foreground",
                compact ? "text-sm" : "text-base",
              )}
            >
              {row.name}
            </span>
            {row.suggestion ? (
              <span className="shrink-0 rounded-md border border-[var(--captain-gold)]/35 px-1.5 py-0.5 captain-type-meta font-medium text-[var(--captain-gold-dim)]">
                {suggestionLabel}
              </span>
            ) : null}
          </span>
          {row.meta ? (
            <span className="mt-0.5 block captain-type-meta text-muted-foreground/70">
              {row.meta}
            </span>
          ) : null}
        </span>
      </span>
      {selected ? (
        <Check
          className="mt-0.5 size-3.5 shrink-0 text-[var(--captain-gold)]"
          aria-hidden
        />
      ) : null}
    </button>
  );
}

function optionDomId(listId: string, index: number): string {
  return `${listId}-option-${index}`;
}

function sectionLength(section: CategoryPickerSection): number {
  if (section.kind === "suggestion") return 1;
  return section.rows.length;
}

function sectionKey(section: CategoryPickerSection, cursor: number): string {
  if (section.kind === "suggestion") return section.row.key;
  if (section.kind === "group") return `group:${section.id}:${cursor}`;
  if (section.kind === "recent") return `recent:${cursor}`;
  return `loose:${cursor}:${section.rows[0]?.key ?? "empty"}`;
}
