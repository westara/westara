"use client";

import {
  ArrowUp,
  Check,
  ChevronRight,
  Loader2,
  Pencil,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";

import { BudgetRuleMatchRow } from "@/components/captain/budget/budget-rule-match-row";
import { Button } from "@/components/ui/button";
import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { isCashWithdrawalRuleNeedle } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { splitBudgetRuleMatches } from "@/lib/captain/budget/budget-rule-detail-shared";
import {
  setAllIds,
  toggleIdInSet,
} from "@/lib/captain/budget/budget-rules-apply-plan-shared";
import { BUDGET_RULE_PREVIEW_LIST_CLASS } from "@/lib/captain/budget/budget-rules-preview-scroll-shared";
import type {
  BudgetRuleRow,
  BudgetRuleTestTransaction,
} from "@/lib/captain/budget/budget-rules-shared";
import { cn } from "@/lib/utils";

const SECTION = "space-y-2 border-t border-border/35 px-3 py-3 sm:px-3.5";
const SECTION_HEAD =
  "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1";
const SECTION_TITLE = "text-sm font-semibold text-foreground";
const LINK_BTN =
  "captain-touch captain-type-meta text-muted-foreground underline-offset-2 hover:text-foreground hover:underline";

type BudgetRuleDetailProps = {
  rule: BudgetRuleRow;
  /** Every rule, to tell which one really wins each booking. */
  rules: BudgetRuleRow[];
  headingId: string;
  testing: boolean;
  matches: BudgetRuleTestTransaction[];
  totalMatched: number | null;
  applying: boolean;
  reordering: boolean;
  openingMatchId: string | null;
  showDelete: boolean;
  onApplySelected?: (transactionIds: string[]) => void;
  onOpenBulkApply?: () => void;
  onOpenMatch?: (match: BudgetRuleTestTransaction) => void;
  onPutAbove?: (winnerId: string) => void;
  onShowRule?: (ruleId: string) => void;
  onEdit: () => void;
  onDelete: () => void;
};

/**
 * One rule, audited: what it did in the last 90 days, then its bookings by
 * what sorting does with them — not applied (apply here), taken by another
 * rule (put this one above it), sorted — and the rule's own actions.
 */
export function BudgetRuleDetail({
  rule,
  rules,
  headingId,
  testing,
  matches,
  totalMatched,
  applying,
  reordering,
  openingMatchId,
  showDelete,
  onApplySelected,
  onOpenBulkApply,
  onOpenMatch,
  onPutAbove,
  onShowRule,
  onEdit,
  onDelete,
}: BudgetRuleDetailProps) {
  const autopilotCopy = useBudgetAutopilotCopy();
  const budgetCopy = useBudgetCopy();
  const copy = autopilotCopy.detail;

  const split = useMemo(
    () => splitBudgetRuleMatches(rule, rules, matches),
    [matches, rule, rules],
  );
  const notAppliedIds = useMemo(
    () => split.notApplied.map((match) => match.id),
    [split.notApplied],
  );

  // Pre-select every not-applied booking; reset when that list changes.
  const selectionEpoch = notAppliedIds.join("|");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(notAppliedIds),
  );
  const [epochSeen, setEpochSeen] = useState(selectionEpoch);
  if (epochSeen !== selectionEpoch) {
    setEpochSeen(selectionEpoch);
    setSelectedIds(new Set(notAppliedIds));
  }
  const selectedCount = notAppliedIds.filter((id) =>
    selectedIds.has(id),
  ).length;
  // Which "taken by" groups show their bookings.
  const [openTaken, setOpenTaken] = useState<Set<string>>(() => new Set());
  // Applied bookings are listed by default; the list scrolls past ~6 rows.
  const [sortedOpen, setSortedOpen] = useState(true);
  // After "Prioritize", the bookings the other rule had sorted move to
  // "Not applied": say why, so the captain can move them on the spot.
  const [prioritized, setPrioritized] = useState<{
    other: string;
    ids: ReadonlySet<string>;
  } | null>(null);
  const prioritizedPending =
    prioritized != null &&
    split.notApplied.some((match) => prioritized.ids.has(match.id));

  const loading = testing && matches.length === 0;
  const builtInCash = isCashWithdrawalRuleNeedle(rule.payeeContains);
  const categoryLabel = budgetCopy.categoryLabel(rule.category);
  const capped = totalMatched != null && totalMatched > matches.length;

  return (
    <section
      aria-labelledby={headingId}
      aria-busy={testing || undefined}
      className="border-t border-border/40 px-3 pb-3.5 pt-3 [overflow-anchor:none] sm:px-4 sm:pb-4 [&_*]:[overflow-anchor:none]"
      data-testid="budget-rule-detail"
    >
      <h4 id={headingId} className="sr-only">
        {copy.heading(rule.payeeContains)}
      </h4>
      <div className="overflow-hidden rounded-xl border border-border/45 bg-[color-mix(in_srgb,var(--muted)_4%,var(--card))]">
        {/* One scope for the whole card: every booking this rule matches,
            all time. Each count below is the length of its own list. */}
        {matches.length > 0 ? (
          <p
            className="px-3 pt-2.5 captain-type-meta text-muted-foreground sm:px-3.5"
            data-testid="budget-rule-detail-summary"
          >
            {copy.summary(totalMatched ?? matches.length)}
            {capped ? ` · ${copy.summaryCapped(matches.length)}` : null}
          </p>
        ) : null}

        {loading ? (
          <div
            className="flex items-center justify-center border-t border-border/35 px-3 py-5"
            role="status"
          >
            <Loader2
              className="size-4 animate-spin text-muted-foreground"
              aria-hidden
            />
            <span className="sr-only">{autopilotCopy.previewSectionLabel}</span>
          </div>
        ) : matches.length === 0 ? (
          <p className={cn(SECTION, "captain-type-meta text-muted-foreground")}>
            {copy.noMatches}
          </p>
        ) : (
          <>
            {/* 1 · Not applied: the rule wins them, the category is still wrong. */}
            {split.notApplied.length > 0 ? (
              <div
                className={SECTION}
                data-testid="budget-rule-detail-not-applied"
              >
                <div className={SECTION_HEAD}>
                  <p
                    className={cn(SECTION_TITLE, "text-[var(--captain-gold)]")}
                  >
                    {copy.notAppliedTitle} · {split.notApplied.length}
                  </p>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      className={LINK_BTN}
                      onClick={() =>
                        setSelectedIds(setAllIds(notAppliedIds, true))
                      }
                    >
                      {autopilotCopy.previewSelectAll}
                    </button>
                    <button
                      type="button"
                      className={LINK_BTN}
                      onClick={() => setSelectedIds(new Set())}
                    >
                      {autopilotCopy.previewSelectNone}
                    </button>
                  </div>
                </div>
                {prioritizedPending ? (
                  <p
                    className="captain-type-meta text-foreground"
                    role="status"
                    data-testid="budget-rule-detail-prioritized"
                  >
                    {copy.prioritizedHint(
                      rule.payeeContains,
                      prioritized?.other ?? "",
                      categoryLabel,
                    )}
                  </p>
                ) : (
                  <p className="captain-type-meta text-muted-foreground">
                    {copy.notAppliedHint(categoryLabel)}
                  </p>
                )}
                <ul
                  className={cn(
                    BUDGET_RULE_PREVIEW_LIST_CLASS,
                    "-mx-3 list-none divide-y divide-border/30 p-0 sm:-mx-3.5",
                  )}
                  data-testid="budget-rule-preview-list"
                >
                  {split.notApplied.map((match) => (
                    <BudgetRuleMatchRow
                      key={match.id}
                      match={match}
                      rule={rule}
                      already={false}
                      checked={selectedIds.has(match.id)}
                      opening={openingMatchId === match.id}
                      onToggleChecked={(id, next) =>
                        setSelectedIds((prev) => toggleIdInSet(prev, id, next))
                      }
                      onOpen={(row) => onOpenMatch?.(row)}
                    />
                  ))}
                </ul>
                {onApplySelected ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      type="button"
                      variant={selectedCount > 0 ? "gold" : "outline"}
                      size="sm"
                      className={cn(
                        "captain-touch h-9 gap-1.5",
                        selectedCount > 0
                          ? "captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
                          : "captain-type-meta",
                      )}
                      disabled={applying || selectedCount === 0}
                      onClick={() =>
                        onApplySelected(
                          notAppliedIds.filter((id) => selectedIds.has(id)),
                        )
                      }
                    >
                      {applying ? (
                        <Loader2
                          className="size-3.5 animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <Check className="size-3.5" aria-hidden />
                      )}
                      {selectedCount === 0
                        ? autopilotCopy.applySelectedZero
                        : autopilotCopy.applySelected(selectedCount)}
                    </Button>
                    {onOpenBulkApply &&
                    totalMatched != null &&
                    totalMatched > matches.length ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="captain-touch h-9 captain-type-meta text-muted-foreground"
                        disabled={applying}
                        onClick={onOpenBulkApply}
                      >
                        {autopilotCopy.openBulkApplyFromPreview}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* 2 · Applied: matched and already in the rule's category. */}
            {split.sorted.length > 0 ? (
              <div className={SECTION}>
                <div className={SECTION_HEAD}>
                  <p className={SECTION_TITLE}>
                    {copy.appliedTitle} · {split.sorted.length}
                  </p>
                  <button
                    type="button"
                    className={LINK_BTN}
                    aria-expanded={sortedOpen}
                    onClick={() => setSortedOpen((open) => !open)}
                  >
                    {sortedOpen ? copy.hideSorted : copy.showSorted}
                  </button>
                </div>
                <p className="captain-type-meta text-muted-foreground">
                  {copy.appliedHint(categoryLabel)}
                </p>
                {sortedOpen ? (
                  <ul
                    className={cn(
                      BUDGET_RULE_PREVIEW_LIST_CLASS,
                      "-mx-3 list-none divide-y divide-border/30 p-0 sm:-mx-3.5",
                    )}
                  >
                    {split.sorted.map((match) => (
                      <BudgetRuleMatchRow
                        key={match.id}
                        match={match}
                        rule={rule}
                        already
                        checked={false}
                        opening={openingMatchId === match.id}
                        onToggleChecked={() => {}}
                        onOpen={(row) => onOpenMatch?.(row)}
                      />
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
            {/* 3 · Taken: another rule wins them. Put this one above it. */}
            {split.taken.length > 0 ? (
              <div className={SECTION} data-testid="budget-rule-detail-taken">
                <p className={SECTION_TITLE}>
                  {copy.takenTitle} ·{" "}
                  {split.taken.reduce((n, g) => n + g.matches.length, 0)}
                </p>
                <p className="captain-type-meta text-muted-foreground">
                  {copy.takenHint(rule.payeeContains)}
                </p>
                <ul className="list-none space-y-1.5 p-0">
                  {split.taken.map((group) => {
                    // Two rules can share a pattern (another category or flow).
                    // Then the name alone does not say which one wins.
                    const sameName =
                      group.rule.payeeContains === rule.payeeContains;
                    const selfName = sameName
                      ? `${rule.payeeContains} → ${budgetCopy.categoryLabel(rule.category)}`
                      : rule.payeeContains;
                    const otherName = sameName
                      ? `${group.rule.payeeContains} → ${budgetCopy.categoryLabel(group.rule.category)}`
                      : group.rule.payeeContains;
                    return (
                      <li key={group.rule.id}>
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <button
                            type="button"
                            className="flex min-w-0 items-center gap-1 rounded-sm text-left text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35 md:text-sm"
                            aria-expanded={openTaken.has(group.rule.id)}
                            data-testid="budget-rule-taken-toggle"
                            onClick={() =>
                              setOpenTaken((prev) =>
                                toggleIdInSet(
                                  prev,
                                  group.rule.id,
                                  !prev.has(group.rule.id),
                                ),
                              )
                            }
                          >
                            <ChevronRight
                              className={cn(
                                "size-3.5 shrink-0 text-muted-foreground transition-transform",
                                openTaken.has(group.rule.id) && "rotate-90",
                              )}
                              aria-hidden
                            />
                            <span className="min-w-0">
                              <span className="font-semibold" translate="no">
                                {group.rule.payeeContains}
                              </span>
                              <span
                                className="px-1 text-muted-foreground"
                                aria-hidden
                              >
                                →
                              </span>
                              <span>
                                {budgetCopy.categoryLabel(group.rule.category)}
                              </span>
                              <span className="captain-type-meta tabular-nums text-muted-foreground">
                                {" "}
                                · {group.matches.length}
                              </span>
                            </span>
                          </button>
                          <div className="flex shrink-0 items-center gap-1">
                            {onPutAbove ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="captain-quiet-outline captain-touch h-9 gap-1.5 px-3"
                                disabled={reordering}
                                aria-label={copy.putAboveAria(
                                  selfName,
                                  otherName,
                                )}
                                data-testid="budget-rule-put-above"
                                onClick={() => {
                                  setPrioritized({
                                    other: otherName,
                                    ids: new Set(
                                      group.matches.map((match) => match.id),
                                    ),
                                  });
                                  onPutAbove(group.rule.id);
                                }}
                              >
                                {reordering ? (
                                  <Loader2
                                    className="size-3.5 animate-spin"
                                    aria-hidden
                                  />
                                ) : (
                                  <ArrowUp className="size-3.5" aria-hidden />
                                )}
                                <span className="max-w-56 truncate">
                                  {copy.putAbove(selfName)}
                                </span>
                              </Button>
                            ) : null}
                            {onShowRule ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="captain-touch h-9 px-2 captain-type-meta text-muted-foreground"
                                onClick={() => onShowRule(group.rule.id)}
                              >
                                {copy.showRule}
                              </Button>
                            ) : null}
                          </div>
                        </div>
                        {openTaken.has(group.rule.id) ? (
                          <ul
                            className={cn(
                              BUDGET_RULE_PREVIEW_LIST_CLASS,
                              "-mx-3 mt-1 list-none divide-y divide-border/30 p-0 sm:-mx-3.5",
                            )}
                            data-testid="budget-rule-taken-list"
                          >
                            {group.matches.map((match) => (
                              <BudgetRuleMatchRow
                                key={match.id}
                                match={match}
                                rule={rule}
                                already={false}
                                taken
                                checked={false}
                                opening={openingMatchId === match.id}
                                onToggleChecked={() => {}}
                                onOpen={(row) => onOpenMatch?.(row)}
                              />
                            ))}
                          </ul>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </>
        )}

        {/* The lists are all-time; the numbers above are 90 days. Say so. */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border/35 px-3 py-2.5 sm:px-3.5">
          <p className="captain-type-meta text-muted-foreground">
            {/* Delete is hidden for the built-in cash rules: say why. */}
            {builtInCash ? (
              <span className="block" data-testid="budget-rule-detail-built-in">
                {copy.builtInCash}
              </span>
            ) : null}
          </p>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="captain-touch h-9 gap-1.5 px-2.5 captain-type-meta"
              data-testid="budget-rule-detail-edit"
              onClick={onEdit}
            >
              <Pencil className="size-3.5" aria-hidden />
              {copy.editRule}
            </Button>
            {showDelete ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="captain-touch h-9 gap-1.5 px-2.5 captain-type-meta text-[var(--captain-crimson)] hover:bg-[var(--captain-crimson)]/8 hover:text-[var(--captain-crimson)]"
                data-testid="budget-rule-detail-delete"
                onClick={onDelete}
              >
                <Trash2 className="size-3.5" aria-hidden />
                {copy.deleteRule}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
