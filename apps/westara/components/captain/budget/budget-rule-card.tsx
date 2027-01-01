"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CopyX,
  GripVertical,
  Pencil,
  Trash2,
} from "lucide-react";
import { useCallback, useRef } from "react";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import {
  BudgetRuleAuditCells,
  BudgetRuleAuditInline,
} from "@/components/captain/budget/budget-rule-audit-cells";
import { BudgetRuleDetail } from "@/components/captain/budget/budget-rule-detail";
import { CaptainGhostOverflowButton } from "@/components/captain/captain-ghost-overflow-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useBudgetRulePreviewScroll } from "@/hooks/use-budget-rule-preview-scroll";
import { isAtmRecognitionRule } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import type { BudgetRuleAuditStats } from "@/lib/captain/budget/budget-rules-analytics-shared";
import type {
  BudgetRuleRow,
  BudgetRuleTestTransaction,
} from "@/lib/captain/budget/budget-rules-shared";
import { cn } from "@/lib/utils";

const DRAG_HANDLE_CLASS = cn(
  "captain-touch relative inline-flex size-4 min-h-0 items-center justify-center rounded-md",
  "text-muted-foreground/55 transition-colors",
  "hover:bg-muted/40 hover:text-foreground",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
  "disabled:pointer-events-none disabled:opacity-30",
  "touch-none cursor-grab active:cursor-grabbing",
  /* 44px hit covers the rank below without a 44px layout well. */
  "after:absolute after:-inset-x-3.5 after:-inset-y-3.5 after:content-[''] md:after:hidden",
);

type BudgetRuleCardProps = {
  rule: BudgetRuleRow;
  /** Category sits on the group header, so the row is the payee only. */
  showCategory?: boolean;
  rank: number;
  reordering: boolean;
  reorderEnabled: boolean;
  deleting: boolean;
  testing: boolean;
  isPreviewOpen: boolean;
  /** Brief deep-link highlight (gold ring). */
  isHighlighted?: boolean;
  previewMatches: BudgetRuleTestTransaction[];
  previewTotalMatched?: number | null;
  /** What the rule did in the last 90 days; null while unknown. */
  audit?: BudgetRuleAuditStats | null;
  /** Rules that win this rule's matches: "visa abrechnung (2), ga (1)". */
  takenByLabel?: string | null;
  /** Exact twin count (same needle+flow+category+band). */
  exactDuplicateCount?: number;
  /** Same needle on the opposite flow — info chip, not a warning. */
  hasCrossFlowTwin?: boolean;
  onTest: () => void;
  onEdit: () => void;
  onDelete: () => void;
  /** Hidden when the actor cannot write this unused rule. */
  showDelete?: boolean;
  onRemoveExactDuplicate?: () => void;
  onApplySelected?: (transactionIds: string[]) => void;
  /** Every rule, so the detail panel can tell who wins each booking. */
  rules: BudgetRuleRow[];
  onPutAbove?: (winnerId: string) => void;
  onShowRule?: (ruleId: string) => void;
  onOpenBulkApply?: () => void;
  onOpenMatch?: (match: BudgetRuleTestTransaction) => void;
  openingMatchId?: string | null;
  applying?: boolean;
};

export function BudgetRuleCard({
  rule,
  showCategory = true,
  rank,
  reordering,
  reorderEnabled,
  deleting,
  testing,
  isPreviewOpen,
  isHighlighted = false,
  previewMatches,
  previewTotalMatched,
  audit = null,
  takenByLabel = null,
  exactDuplicateCount = 0,
  hasCrossFlowTwin = false,
  onTest,
  onEdit,
  onDelete,
  showDelete = true,
  onRemoveExactDuplicate,
  onApplySelected,
  rules,
  onPutAbove,
  onShowRule,
  onOpenBulkApply,
  onOpenMatch,
  openingMatchId = null,
  applying = false,
}: BudgetRuleCardProps) {
  const autopilotCopy = useBudgetAutopilotCopy();
  const budgetCopy = useBudgetCopy();
  const portemonnaieRule = isAtmRecognitionRule(rule);
  const previewHeadingId = `rule-preview-${rule.id}`;
  const rangeLabel = autopilotCopy.amountRangeLabel(
    rule.amountMin,
    rule.amountMax,
  );

  const rowElRef = useRef<HTMLLIElement | null>(null);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: rule.id,
    disabled: !reorderEnabled || reordering || isPreviewOpen,
  });
  const setRowRef = useCallback(
    (node: HTMLLIElement | null) => {
      rowElRef.current = node;
      setNodeRef(node);
    },
    [setNodeRef],
  );
  const preparePreviewToggle = useBudgetRulePreviewScroll({
    ruleId: rule.id,
    isPreviewOpen,
    testing,
    rowRef: rowElRef,
  });

  // The row is the rule: the match needle owns the first line. Flow, the
  // both-directions fact, the rename, and an exact amount sit under it.
  // Where the rule came from lives in the edit sheet, not on every row.
  // That fact is words in the meta line, not a title pill, so a phone row
  // does not trade the needle for "ein & aus".
  const displayAs = rule.displayPayee?.trim()
    ? autopilotCopy.chipDisplayAs(rule.displayPayee.trim())
    : null;
  const categoryName = budgetCopy.categoryLabel(rule.category);
  const isExactDuplicate = exactDuplicateCount > 0;
  const crossFlowLabel =
    !isExactDuplicate && hasCrossFlowTwin ? autopilotCopy.crossFlowInfo : null;
  // Income / expense is the arrow in front of the name, not a word on every
  // grey line. The wallet rule keeps its words ("Transfer · Wallet").
  const flowMeta = portemonnaieRule ? autopilotCopy.chipPortemonnaie : null;
  const flowMarkLabel = portemonnaieRule
    ? autopilotCopy.chipPortemonnaie
    : autopilotCopy.chipFlowLabel(rule.flow);
  const FlowMark = portemonnaieRule
    ? ArrowLeftRight
    : rule.flow === "income"
      ? ArrowDownLeft
      : ArrowUpRight;
  // Lead stays whole (this rule's direction, then both-directions). The
  // rename ellipsizes. A title pill here used to eat the match needle.
  const metaLead = [flowMeta, portemonnaieRule ? null : crossFlowLabel]
    .filter(Boolean)
    .join(" · ");
  const metaTail = [portemonnaieRule ? null : displayAs, rangeLabel]
    .filter(Boolean)
    .join(" · ");

  const conflictAriaParts = [
    audit ? autopilotCopy.audit.rowAria(audit) : null,
    isExactDuplicate ? autopilotCopy.duplicatePillAria : null,
    audit && audit.taken > 0 && takenByLabel
      ? autopilotCopy.audit.takenBy(takenByLabel)
      : null,
    crossFlowLabel ? autopilotCopy.crossFlowInfoAria : null,
  ].filter(Boolean);
  const busy = testing || deleting;

  return (
    <li
      ref={setRowRef}
      id={`budget-rule-${rule.id}`}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={cn(
        /* Row lives inside the unified list shell — no per-card fleet panel. */
        "group/rule relative list-none transition-[background-color,box-shadow] duration-[var(--duration-captain-whisper)] ease-[var(--ease-captain-calm)]",
        isPreviewOpen &&
          "bg-[color-mix(in_srgb,var(--captain-gold)_4%,transparent)]",
        isHighlighted &&
          "bg-[color-mix(in_srgb,var(--captain-gold)_6%,transparent)] ring-1 ring-inset ring-[var(--captain-gold)]/25",
        isDragging &&
          "z-20 rounded-lg bg-card/95 shadow-lg ring-1 ring-[var(--captain-gold)]/30",
      )}
    >
      {/* Fixed columns: name and grey line | status | ⋯. Nothing on the
          title line but the name, so every row has the same height and the
          names, markers and menus line up down the list. */}
      <div className="flex items-center gap-2 px-3 py-2.5 sm:gap-3 sm:px-4">
        {reorderEnabled ? (
          <div className="flex h-8 w-6 shrink-0 flex-col items-center justify-between py-0.5">
            <button
              type="button"
              className={DRAG_HANDLE_CLASS}
              disabled={reordering || isPreviewOpen}
              title={autopilotCopy.dragHandleAria(rule.payeeContains)}
              aria-label={autopilotCopy.priorityAria(rule.payeeContains)}
              {...attributes}
              {...(!reordering && !isPreviewOpen ? listeners : {})}
            >
              <GripVertical className="size-3.5" aria-hidden />
            </button>
            <span
              className="captain-type-label leading-none tabular-nums text-muted-foreground/75"
              title={autopilotCopy.ruleCardRank(rank)}
              aria-hidden
            >
              {rank}
            </span>
          </div>
        ) : null}

        <button
          type="button"
          className="captain-focus-ring captain-touch min-h-0 min-w-0 flex-1 rounded-md text-left transition-colors hover:bg-muted/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35"
          aria-expanded={isPreviewOpen}
          aria-controls={isPreviewOpen ? previewHeadingId : undefined}
          data-testid="budget-rule-open"
          aria-label={[
            autopilotCopy.detail.rowAria(rule.payeeContains),
            flowMarkLabel,
            ...conflictAriaParts,
          ].join(", ")}
          // The row opens its audit panel; ⋯ → Edit opens the form.
          onClick={() => {
            preparePreviewToggle(!isPreviewOpen);
            onTest();
          }}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {/* Flow at a glance, in its own column so names stay aligned:
                shape says in / out (not colour alone); only income is gold,
                so the few income rules stand out among the expenses. */}
            <span
              className={cn(
                // w-7: the group bar's tile width, so the arrow sits under the
                // tile and the name lines up with the category name.
                "inline-flex h-4 w-7 shrink-0 items-center justify-center",
                rule.flow === "income" && !portemonnaieRule
                  ? "text-[var(--captain-gold)]"
                  : "text-muted-foreground/70",
              )}
              title={flowMarkLabel}
              data-testid="budget-rule-flow-mark"
              data-flow={portemonnaieRule ? "wallet" : rule.flow}
            >
              <FlowMark className="size-4" aria-hidden />
            </span>
            {/* Under a category header the tile would repeat the header. */}
            {showCategory ? (
              <BudgetCategoryTile category={rule.category} flow={rule.flow} />
            ) : null}
            <div className="min-w-0 flex-1">
              <p
                className="truncate text-base font-semibold leading-5 tracking-tight text-foreground md:text-sm"
                title={rule.payeeContains}
              >
                <span translate="no">{rule.payeeContains}</span>
                {showCategory ? (
                  <>
                    <span
                      className="px-1 font-normal text-muted-foreground"
                      aria-hidden
                    >
                      →
                    </span>
                    <span>{categoryName}</span>
                  </>
                ) : null}
              </p>
              {/* Grey line only when there is a detail: one-line rows are the
                  plain case, a second line means "look, something differs". */}
              {isExactDuplicate || metaLead || metaTail ? (
                <p className="mt-0.5 flex min-w-0 items-baseline captain-type-meta text-muted-foreground">
                  {isExactDuplicate ? (
                    <span
                      className="shrink-0 font-medium text-[var(--captain-crimson)]"
                      title={autopilotCopy.duplicatePillAria}
                      data-testid="budget-rule-duplicate-pill"
                    >
                      {autopilotCopy.duplicatePill}
                      {metaLead || metaTail ? (
                        <span aria-hidden>{"\u00A0· "}</span>
                      ) : null}
                    </span>
                  ) : null}
                  {metaLead ? (
                    <span
                      className="max-w-[70%] shrink-0 truncate"
                      title={
                        crossFlowLabel
                          ? autopilotCopy.crossFlowInfoAria
                          : metaLead
                      }
                      data-testid={
                        crossFlowLabel ? "budget-rule-cross-flow" : undefined
                      }
                    >
                      {metaLead}
                    </span>
                  ) : null}
                  {metaTail ? (
                    <span className="min-w-0 truncate" title={metaTail}>
                      {/* NBSP: a flex item's leading space collapses ("income· Learned"). */}
                      {metaLead ? <span aria-hidden>{"\u00A0· "}</span> : null}
                      {metaTail}
                    </span>
                  ) : null}
                </p>
              ) : null}
              {/* Phones: the audit counts as a line (no room for columns). */}
              <BudgetRuleAuditInline audit={audit} />
            </div>
          </div>
        </button>

        {/* Audit columns (last 90 days), same widths as the list header. */}
        <BudgetRuleAuditCells audit={audit} takenByLabel={takenByLabel} />

        {/* One ⋯ for Edit / Delete, as in "To review". Mouse: always there,
            dimmed, full on row hover or focus, so Delete stays findable. */}
        <div
          className={cn(
            "flex shrink-0",
            !isPreviewOpen &&
              !busy &&
              "transition-opacity duration-150 [@media(hover:hover)]:opacity-45 [@media(hover:hover)]:group-hover/rule:opacity-100 [@media(hover:hover)]:group-focus-within/rule:opacity-100 [@media(hover:hover)]:has-[[aria-expanded=true]]:opacity-100",
          )}
        >
          <DropdownMenu>
            <DropdownMenuTrigger
              type="button"
              aria-label={autopilotCopy.actionsAria(rule.payeeContains)}
              data-testid="budget-rule-actions"
              render={
                <CaptainGhostOverflowButton
                  busy={busy}
                  className="after:absolute after:-inset-1.5 after:content-[''] md:after:hidden"
                />
              }
            />
            <DropdownMenuContent align="end" className="min-w-[11rem]">
              <DropdownMenuItem data-testid="budget-rule-edit" onClick={onEdit}>
                <Pencil aria-hidden />
                {autopilotCopy.menuEdit}
              </DropdownMenuItem>
              {isExactDuplicate && onRemoveExactDuplicate ? (
                <DropdownMenuItem
                  data-testid="budget-rule-duplicate-remove"
                  onClick={onRemoveExactDuplicate}
                >
                  <CopyX aria-hidden />
                  {autopilotCopy.duplicateRemove}
                </DropdownMenuItem>
              ) : null}
              {showDelete ? (
                <DropdownMenuItem
                  variant="destructive"
                  disabled={deleting}
                  data-testid="budget-rule-delete"
                  onClick={onDelete}
                >
                  <Trash2 aria-hidden />
                  {autopilotCopy.menuDelete}
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {isPreviewOpen ? (
        <BudgetRuleDetail
          rule={rule}
          rules={rules}
          headingId={previewHeadingId}
          testing={testing}
          matches={previewMatches}
          totalMatched={previewTotalMatched ?? null}
          applying={applying}
          reordering={reordering}
          openingMatchId={openingMatchId}
          showDelete={showDelete}
          onApplySelected={onApplySelected}
          onOpenBulkApply={onOpenBulkApply}
          onOpenMatch={onOpenMatch}
          onPutAbove={onPutAbove}
          onShowRule={onShowRule}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ) : null}
    </li>
  );
}
