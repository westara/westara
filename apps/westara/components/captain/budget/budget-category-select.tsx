"use client";

import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type KeyboardEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  type BudgetCategoryPickerLabels,
  BudgetCategoryPickerMenu,
} from "@/components/captain/budget/budget-category-picker-menu";
import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { BudgetCopy } from "@/hooks/use-budget-copy";
import { useIsMobile } from "@/hooks/use-mobile";
import type {
  BudgetCategoryOption,
  BudgetFlow,
} from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetCategoryIconStyle } from "@/lib/captain/budget/budget-category-icons-shared";
import {
  categoryRecentsCache,
  subscribeBudgetCategoryRecents,
  writeBudgetCategoryRecents,
} from "@/lib/captain/budget/budget-category-picker-recents";
import {
  applyCategoryPickerKey,
  buildCategoryPickerModel,
  type CategoryPickerCandidate,
  categoryPickerGroupId,
  categorySearchSynonyms,
  clampCategoryPickerIndex,
  pushBudgetCategoryRecent,
  recentValuesForFlow,
} from "@/lib/captain/budget/budget-category-picker-shared";
import { cn } from "@/lib/utils";

export type BudgetCategoryTrailingOption = {
  value: string;
  label: string;
};

export type BudgetCategoryEmptyOption = {
  value: string;
  label: string;
};

type BudgetCategorySelectProps = {
  id: string;
  value: string;
  onValueChange: (value: string) => void;
  options: readonly BudgetCategoryOption[];
  copy: BudgetCopy;
  className?: string;
  ariaLabel: string;
  required?: boolean;
  disabled?: boolean;
  trailingOptions?: readonly BudgetCategoryTrailingOption[];
  /** Blank row, such as a contract with no category yet. */
  emptyOption?: BudgetCategoryEmptyOption;
  /** Rule or import proposal. Pinned first with the suggestion chip. */
  suggestionValue?: string | null;
  /** Override closed trigger label (e.g. custom-category sentinel). */
  triggerLabel?: string;
  /** @deprecated Solid tile is the product mark; glyph pack is ignored. */
  iconStyle?: BudgetCategoryIconStyle;
  /** Open the list at once: a row mounts the picker on its first click. */
  defaultOpen?: boolean;
  /** Income vs expense — drives classification meta copy (not “Flexibles Ausgeben” on income). */
  flow?: BudgetFlow;
};

type CategorySelectCopy = Pick<
  BudgetCopy,
  "categoryLabel" | "categoryPickerMeta" | "entryKindLabel"
>;

export function BudgetCategorySelect(props: BudgetCategorySelectProps) {
  const t = useTranslations("budget.categoryPicker");
  const labels: BudgetCategoryPickerLabels & {
    recent: string;
    create: string;
    ungrouped: string;
    close: string;
  } = {
    searchPlaceholder: t("searchPlaceholder"),
    searchAria: t("searchAria"),
    suggestion: t("suggestion"),
    empty: t("empty"),
    clear: t("clear"),
    recent: t("recent"),
    create: t("create"),
    ungrouped: t("ungrouped"),
    close: t("close"),
  };
  return <BudgetCategorySelectView {...props} labels={labels} />;
}

export function BudgetCategorySelectView({
  id,
  value,
  onValueChange,
  options,
  copy,
  className,
  ariaLabel,
  required = false,
  disabled = false,
  trailingOptions = [],
  emptyOption,
  suggestionValue,
  flow = "expense",
  triggerLabel,
  defaultOpen = false,
  labels,
}: BudgetCategorySelectProps & {
  labels: BudgetCategoryPickerLabels & {
    recent: string;
    create: string;
    ungrouped: string;
    close: string;
  };
}) {
  const isMobile = useIsMobile();
  const listId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const keepQueryOnOpen = useRef(false);
  const [open, setOpen] = useState(defaultOpen);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const recents = useSyncExternalStore(
    subscribeBudgetCategoryRecents,
    categoryRecentsCache.getClientSnapshot,
    categoryRecentsCache.getServerSnapshot,
  );

  const candidates = useMemo(
    () =>
      options.map((option) =>
        toCandidate(option, copy, flow, labels.ungrouped),
      ),
    [copy, flow, labels.ungrouped, options],
  );
  const trailing = useMemo(
    () => trailingOptions.map((option) => trailingCandidate(option)),
    [trailingOptions],
  );
  const emptyCandidate = useMemo(
    () => (emptyOption ? emptyCandidateFrom(emptyOption) : null),
    [emptyOption],
  );
  const allowed = useMemo(
    () => new Set(candidates.map((row) => row.value)),
    [candidates],
  );
  const recentValues = useMemo(
    () => recentValuesForFlow(recents, flow, allowed),
    [allowed, flow, recents],
  );
  const model = useMemo(
    () =>
      buildCategoryPickerModel({
        options: candidates,
        emptyOption: emptyCandidate,
        trailing,
        query,
        recentValues,
        suggestionValue,
        recentLabel: labels.recent,
        createLabel: labels.create,
      }),
    [
      candidates,
      emptyCandidate,
      labels.create,
      labels.recent,
      query,
      recentValues,
      suggestionValue,
      trailing,
    ],
  );
  const safeIndex = clampCategoryPickerIndex(activeIndex, model.rows.length);

  useEffect(() => {
    if (!open) return;
    keepQueryOnOpen.current = false;
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  function closeMenu() {
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  }

  function choose(next: string) {
    onValueChange(next);
    if (next && next !== "__custom__" && allowed.has(next)) {
      writeBudgetCategoryRecents(
        pushBudgetCategoryRecent(recents, { value: next, flow }),
      );
    }
    closeMenu();
  }

  function onQueryChange(next: string) {
    setQuery(next);
    setActiveIndex(0);
  }

  function onTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const next = applyCategoryPickerKey(
      {
        open,
        query,
        activeIndex: safeIndex,
        rowCount: model.rows.length,
      },
      event.key,
      {
        meta: event.metaKey,
        ctrl: event.ctrlKey,
        alt: event.altKey,
        fromTrigger: !open,
      },
    );
    if (next.selectIndex != null) {
      const row = model.rows[next.selectIndex];
      if (row) {
        event.preventDefault();
        event.stopPropagation();
        choose(row.value);
      }
      return;
    }
    if (!next.preventDefault) return;
    event.preventDefault();
    event.stopPropagation();
    if (next.open && !open && next.query) keepQueryOnOpen.current = true;
    setQuery(next.query);
    setActiveIndex(next.activeIndex);
    setOpen(next.open);
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const next = applyCategoryPickerKey(
      {
        open: true,
        query,
        activeIndex: safeIndex,
        rowCount: model.rows.length,
      },
      event.key,
    );
    if (next.selectIndex != null) {
      const row = model.rows[next.selectIndex];
      if (row) {
        event.preventDefault();
        event.stopPropagation();
        choose(row.value);
      }
      return;
    }
    if (!next.preventDefault) return;
    event.preventDefault();
    event.stopPropagation();
    setActiveIndex(next.activeIndex);
    if (!next.open) closeMenu();
  }

  const selected = options.find((row) => row.value === value);
  const trailingSelected = trailingOptions.find((row) => row.value === value);
  const emptySelected = emptyOption?.value === value ? emptyOption : undefined;
  const closedText =
    triggerLabel ??
    (trailingSelected
      ? trailingSelected.label
      : emptySelected
        ? emptySelected.label
        : selected
          ? copy.categoryLabel(selected.value)
          : value);
  const closedCategoryKey =
    !triggerLabel && !trailingSelected && !emptySelected && selected
      ? selected.value
      : null;

  const trigger = (
    <PopoverTrigger
      ref={triggerRef}
      id={id}
      type="button"
      disabled={disabled}
      role={open ? undefined : "combobox"}
      aria-label={ariaLabel}
      aria-required={required || undefined}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? listId : undefined}
      aria-autocomplete={open ? undefined : "list"}
      className={cn(
        "budget-form-select captain-touch inline-flex items-center justify-between gap-2 text-left",
        className,
      )}
      onKeyDown={onTriggerKeyDown}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2 font-medium text-foreground">
        {closedCategoryKey ? (
          <BudgetCategoryTile category={closedCategoryKey} flow={flow} />
        ) : null}
        <span className="min-w-0 truncate">{closedText}</span>
      </span>
      <ChevronDown
        className="size-4 shrink-0 text-muted-foreground/45"
        aria-hidden
      />
    </PopoverTrigger>
  );

  const menu = (
    <BudgetCategoryPickerMenu
      listId={listId}
      query={query}
      onQueryChange={onQueryChange}
      model={model}
      activeIndex={safeIndex}
      selectedValue={value}
      labels={labels}
      listLabel={ariaLabel}
      inputRef={inputRef}
      compact={!isMobile}
      flow={flow}
      onHighlight={setActiveIndex}
      onSelect={choose}
      onInputKeyDown={onInputKeyDown}
    />
  );

  const sheet = isMobile ? (
    <>
      <button
        type="button"
        className="absolute inset-0 bg-black/10"
        aria-label={labels.close}
        onClick={closeMenu}
      />
      <div
        className="relative flex max-h-[min(70dvh,32rem)] w-full min-h-0 flex-col rounded-t-2xl border border-border bg-popover pb-[env(safe-area-inset-bottom)] text-popover-foreground shadow-md"
        data-testid="budget-category-sheet"
      >
        <div
          className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border"
          aria-hidden
        />
        {menu}
      </div>
    </>
  ) : (
    menu
  );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next && !keepQueryOnOpen.current) {
          setQuery("");
          setActiveIndex(0);
        }
        keepQueryOnOpen.current = false;
        setOpen(next);
      }}
    >
      {trigger}
      <PopoverContent
        align={isMobile ? "center" : "start"}
        side="bottom"
        sideOffset={isMobile ? 0 : 4}
        positionerClassName={isMobile ? "z-[70]" : undefined}
        positionerStyle={
          isMobile
            ? {
                position: "fixed",
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                width: "100%",
                height: "100%",
                transform: "none",
              }
            : undefined
        }
        className={
          isMobile
            ? "relative flex h-full w-full max-w-none items-end rounded-none border-0 bg-transparent p-0 shadow-none"
            : "w-[var(--anchor-width)] min-w-64 p-0"
        }
      >
        {open ? sheet : null}
      </PopoverContent>
    </Popover>
  );
}

function toCandidate(
  option: BudgetCategoryOption,
  copy: CategorySelectCopy,
  flow: BudgetFlow,
  ungrouped: string,
): CategoryPickerCandidate {
  const groupId = categoryPickerGroupId(option.defaultKind);
  return {
    value: option.value,
    name: copy.categoryLabel(option.value),
    meta: copy.categoryPickerMeta(option, flow),
    groupId,
    group: option.defaultKind
      ? copy.entryKindLabel(option.defaultKind, flow)
      : ungrouped,
    synonyms: categorySearchSynonyms(option.value),
    icon: true,
  };
}

function trailingCandidate(
  option: BudgetCategoryTrailingOption,
): CategoryPickerCandidate {
  return {
    value: option.value,
    name: option.label,
    meta: "",
    groupId: "trailing",
    group: "",
    synonyms: [],
    icon: false,
  };
}

function emptyCandidateFrom(
  option: BudgetCategoryEmptyOption,
): CategoryPickerCandidate {
  return {
    value: option.value,
    name: option.label,
    meta: "",
    groupId: "empty",
    group: "",
    synonyms: [],
    icon: false,
  };
}
