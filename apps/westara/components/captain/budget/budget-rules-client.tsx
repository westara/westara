"use client";

import { closestCenter, DndContext } from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  CopyCheck,
  ListChecks,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { BudgetRulesAuditHeader } from "@/components/captain/budget/budget-rule-audit-cells";
import { BudgetRuleCard } from "@/components/captain/budget/budget-rule-card";
import { BudgetRuleFormSheet } from "@/components/captain/budget/budget-rule-form-sheet";
import { BudgetRulesAnalyticsPanel } from "@/components/captain/budget/budget-rules-analytics-panel";
import { BudgetRulesApplySheet } from "@/components/captain/budget/budget-rules-apply-sheet";
import { BudgetRulesDuplicatesSheet } from "@/components/captain/budget/budget-rules-duplicates-sheet";
import { BudgetRulesExample } from "@/components/captain/budget/budget-rules-example";
import {
  BudgetRulesIntro,
  useBudgetRulesIntroDismissed,
} from "@/components/captain/budget/budget-rules-intro";
import { BudgetRulesListToolbar } from "@/components/captain/budget/budget-rules-list-toolbar";
import { BudgetRulesMatchOrderBanner } from "@/components/captain/budget/budget-rules-match-order-banner";
import { BudgetRulesReviewBlock } from "@/components/captain/budget/budget-rules-review-block";
import { BudgetRulesSuggestSheet } from "@/components/captain/budget/budget-rules-suggest-sheet";
import { BudgetRulesZustandPanel } from "@/components/captain/budget/budget-rules-zustand-panel";
import { BudgetTransactionMiniSheet } from "@/components/captain/budget/budget-transaction-mini-sheet";
import { OwnAccountTransferProposals } from "@/components/captain/budget/own-account-transfer-proposals";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { CaptainGhostOverflowButton } from "@/components/captain/captain-ghost-overflow-button";
import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { HouseholdPersonFilterChip } from "@/components/captain/household/household-person-filter-chip";
import { Illustration } from "@/components/captain/illustration";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  type UseBudgetRulesClientArgs,
  useBudgetRulesClient,
} from "@/hooks/use-budget-rules-client";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { isCashWithdrawalRuleNeedle } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { summarizeBudgetRuleListConflicts } from "@/lib/captain/budget/budget-rule-conflicts-shared";
import { budgetRuleAuditNeedsLook } from "@/lib/captain/budget/budget-rules-analytics-shared";
import {
  groupBudgetRulesByCategory,
  orderBudgetRuleGroupsByLabel,
  pickBudgetRulesExample,
} from "@/lib/captain/budget/budget-rules-filter-shared";
import {
  type BudgetRuleRow,
  sortBudgetRulesByPriority,
} from "@/lib/captain/budget/budget-rules-shared";
import type { BudgetRuleSuggestion } from "@/lib/captain/budget/budget-rules-suggest-engine-shared";
import { unusedRuleConfirmMessage } from "@/lib/captain/budget/budget-rules-unused-restore-shared";
import {
  type BudgetRulesZustandChip,
  type BudgetRulesZustandSnapshot,
  zustandListRuleIds,
} from "@/lib/captain/budget/budget-rules-zustand-shared";
import { BUDGET_AUTOPILOT_HELP_HREF } from "@/lib/captain/budget/budget-ui-shared";
import {
  CAPTAIN_EMPTY_BTN_GOLD,
  CAPTAIN_EMPTY_BTN_OUTLINE,
  CAPTAIN_EMPTY_LINK_CLASS,
  CAPTAIN_HEADER_ACTION_CLASS,
} from "@/lib/captain/core/ui-classes-shared";
import { openBankStatementImport } from "@/lib/captain/import/quick-import-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

export type BudgetRulesClientProps = UseBudgetRulesClientArgs & {
  shell: {
    eyebrow: string;
    title: string;
    description: string;
    infoTip?: string;
  };
  matchOrderCount: number;
  matchOrderOwnerId: string;
  zustand: BudgetRulesZustandSnapshot;
};

export function BudgetRulesClient({
  shell,
  matchOrderCount,
  matchOrderOwnerId,
  zustand,
  ...rulesArgs
}: BudgetRulesClientProps) {
  const [zustandChip, setZustandChip] = useState<BudgetRulesZustandChip | null>(
    null,
  );
  const [zustandChipOwner, setZustandChipOwner] = useState(zustand.ownerId);
  // "To review" total: rule suggestions + possible transfers.
  // null = that source is still loading (the panel holds its space).
  const [reviewRuleCount, setReviewRuleCount] = useState<number | null>(null);
  const [reviewTransferCount, setReviewTransferCount] = useState<number | null>(
    null,
  );
  if (zustandChipOwner !== zustand.ownerId) {
    setZustandChipOwner(zustand.ownerId);
    setZustandChip(null);
  }
  const [adjustDraft, setAdjustDraft] = useState<BudgetRuleSuggestion | null>(
    null,
  );
  const [confirmUnused, setConfirmUnused] = useState<BudgetRuleRow | null>(
    null,
  );
  const zustandCopy = useTranslations("budget.autopilot.zustand");
  const {
    copy,
    budgetCopy,
    autopilotCopy,
    listCopy,
    confirmDelete,
    setConfirmDelete,
    handleDeleteUnused,
    confirmDuplicateRemove,
    setConfirmDuplicateRemove,
    duplicatesSheetOpen,
    setDuplicatesSheetOpen,
    openRemoveExactDuplicate,
    handleRemoveExactDuplicate,
    rules,
    setRules,
    analytics,
    loading,
    deletingId,
    testingId,
    reordering,
    formOpen,
    formInstanceId,
    handleFormOpenChange,
    handleRuleSaved,
    editRule,
    previewRuleId,
    previewMatches,
    previewTotalMatched,
    previewMatchRow,
    previewMatchOpen,
    previewMatchPeriod,
    openingMatchId,
    handleOpenPreviewMatch,
    handlePreviewMatchOpenChange,
    handlePreviewMatchSaved,
    applyingId,
    listFilter,
    setListFilter,
    searchComposition,
    listSort,
    setListSort,
    applySheetOpen,
    setApplySheetOpen,
    applySheetRuleIds,
    setApplySheetRuleIds,
    suggestOpen,
    setSuggestOpen,
    suggestSource,
    setSuggestSource,
    openSuggestFromHistory,
    highlightRuleId,
    rankById,
    activeListFilter,
    visibleRules,
    categoryCountMap,
    categoryOptions,
    overlapCount,
    hasActiveFilters,
    reorderEnabled,
    refresh,
    registerApplyUndo,
    handleDelete,
    sensors,
    activeDragId,
    setActiveDragId,
    handleDragStart,
    handleDragEnd,
    handleDragCancel,
    handleTest,
    moveRuleAbove,
    handleApplySelected,
    openCreate,
    openEdit,
    openBulkApply,
    clearFilters: clearListFilters,
  } = useBudgetRulesClient(rulesArgs);
  const introDismissed = useBudgetRulesIntroDismissed();

  const examplePick = pickBudgetRulesExample({
    topPayees: analytics.topPayees,
    rules,
  });
  const exampleSource = examplePick
    ? {
        payee: examplePick.payee,
        category: budgetCopy.categoryLabel(examplePick.category),
      }
    : null;
  const formatLocale = useFormatLocale();
  // Audit (last 90 days): which rules need a look, which matched nothing.
  const ruleAudit = analytics.ruleAudit;
  const auditIds = useMemo(() => {
    const attentionRuleIds: string[] = [];
    const noMatchRuleIds: string[] = [];
    if (ruleAudit) {
      for (const rule of rules) {
        const stats = ruleAudit[rule.id];
        if (!stats) continue;
        if (budgetRuleAuditNeedsLook(stats)) attentionRuleIds.push(rule.id);
        if (stats.matches === 0) noMatchRuleIds.push(rule.id);
      }
    }
    return { attentionRuleIds, noMatchRuleIds };
  }, [ruleAudit, rules]);
  const payeeById = useMemo(
    () => new Map(rules.map((rule) => [rule.id, rule.payeeContains])),
    [rules],
  );
  const takenByLabelFor = (ruleId: string): string | null => {
    const takenBy = ruleAudit?.[ruleId]?.takenBy;
    if (!takenBy) return null;
    const parts = Object.entries(takenBy)
      .sort((a, b) => b[1] - a[1])
      .map(([id, count]) => `${payeeById.get(id) ?? "?"} (${count})`);
    return parts.length > 0 ? parts.join(", ") : null;
  };
  // "Show rule" in a detail panel: open that rule's panel and bring it into
  // view (it may sit in another group). No-op if a filter hides it.
  const showRule = (ruleId: string) => {
    const target = rules.find((row) => row.id === ruleId);
    if (!target) return;
    if (previewRuleId !== target.id) void handleTest(target);
    requestAnimationFrame(() => {
      document
        .getElementById(`budget-rule-${ruleId}`)
        ?.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  };
  const listedRules = useMemo(() => {
    const ids = zustandListRuleIds(
      zustandChip,
      zustand.duplicateRuleIds,
      zustand.unusedRuleIds,
      auditIds,
    );
    if (!ids) return visibleRules;
    return visibleRules.filter((rule) => ids.has(rule.id));
  }, [
    auditIds,
    visibleRules,
    zustand.duplicateRuleIds,
    zustand.unusedRuleIds,
    zustandChip,
  ]);
  // "Show only" in Filters: the quick chips plus overlapping patterns, one
  // choice at a time. Overlaps lives in the saved list view, chips do not.
  const showOnly: string | null =
    zustandChip ?? (activeListFilter.overlapsOnly ? "overlaps" : null);
  const showOnlyOptions = [
    {
      id: "attention",
      label: autopilotCopy.audit.chipNeedsLook,
      count: auditIds.attentionRuleIds.length,
    },
    {
      id: "noMatches",
      label: autopilotCopy.audit.chipNoMatches,
      count: auditIds.noMatchRuleIds.length,
    },
    {
      id: "duplicates",
      label: autopilotCopy.list.duplicates,
      count: zustand.duplicateGroupCount,
    },
    {
      id: "unused",
      label: autopilotCopy.list.unused,
      count: zustand.unusedRuleIds.length,
    },
    {
      id: "overlaps",
      label: autopilotCopy.list.overlapsPatterns,
      count: overlapCount,
    },
  ].filter((item) => item.count > 0 || item.id === showOnly);
  const setShowOnly = (id: string | null) => {
    setZustandChip(
      id == null || id === "overlaps" ? null : (id as BudgetRulesZustandChip),
    );
    setListFilter((prev) => ({ ...prev, overlapsOnly: id === "overlaps" }));
  };
  const clearFilters = () => {
    clearListFilters();
    setZustandChip(null);
  };
  const ruleGroups =
    listSort === "category"
      ? orderBudgetRuleGroupsByLabel(
          groupBudgetRulesByCategory(listedRules),
          budgetCopy.categoryLabel,
          formatLocale,
        )
      : [{ category: "", rules: listedRules }];
  const showCategoryGroups = listSort === "category" && ruleGroups.length > 1;

  function openAdd() {
    setAdjustDraft(null);
    openCreate();
  }

  const pageActions = (
    <div className="flex shrink-0 items-center justify-end gap-2">
      {/* Same outline "+ Label" as Spend's "+ Booking"; icon-only on phones. */}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={CAPTAIN_HEADER_ACTION_CLASS}
        onClick={openAdd}
        aria-label={autopilotCopy.newEntryAria}
        title={autopilotCopy.newEntry}
        data-testid="budget-rules-add"
      >
        <Plus className="size-4 shrink-0" aria-hidden />
        <span className="hidden sm:inline">{autopilotCopy.newEntryShort}</span>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={autopilotCopy.toolbarActionsAria}
          title={autopilotCopy.toolbarActionsTitle}
          data-testid="budget-rules-toolbar-more"
          render={<CaptainGhostOverflowButton />}
        />
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem
            data-testid="budget-rules-suggest-open"
            onClick={openSuggestFromHistory}
          >
            <Sparkles className="size-4" aria-hidden />
            {autopilotCopy.suggest.open}
          </DropdownMenuItem>
          {rules.length > 0 ? (
            <DropdownMenuItem
              data-testid="budget-rules-bulk-apply-open"
              onClick={() => openBulkApply()}
            >
              <ListChecks className="size-4" aria-hidden />
              {autopilotCopy.bulkApply.open}
            </DropdownMenuItem>
          ) : null}
          {rules.length > 0 ? (
            <DropdownMenuItem
              data-testid="budget-rules-check-duplicates"
              onClick={() => setDuplicatesSheetOpen(true)}
            >
              <CopyCheck className="size-4" aria-hidden />
              {autopilotCopy.checkDuplicates}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            disabled={loading}
            onClick={() => {
              void refresh().then((rows) => {
                if (rows) toast.success(autopilotCopy.toast.refreshed);
              });
            }}
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <RefreshCw className="size-4" aria-hidden />
            )}
            {autopilotCopy.refresh}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  return (
    <CaptainPageShell
      eyebrow={shell.eyebrow}
      title={shell.title}
      titleBadge={<HouseholdPersonFilterChip />}
      description={shell.description}
      infoTip={shell.infoTip}
      compact
      showDescription
      actions={pageActions}
    >
      <div className="household-page-calm fleet-stagger">
        {!introDismissed ? (
          <div
            className={cn(rules.length > 0 && "border-b border-border/25 pb-1")}
          >
            <BudgetRulesIntro
              showCreate={rules.length === 0}
              onCreate={() => {
                setAdjustDraft(null);
                openCreate();
              }}
            >
              {rules.length === 0 ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    className={CAPTAIN_EMPTY_BTN_OUTLINE}
                    onClick={() => openBankStatementImport()}
                  >
                    {budgetCopy.spendPage.importBankCsv}
                  </Button>
                  <Link
                    href="/budget/spend"
                    className={CAPTAIN_EMPTY_LINK_CLASS}
                  >
                    {copy.monthlyRecapActualsCta}
                  </Link>
                </>
              ) : null}
            </BudgetRulesIntro>
          </div>
        ) : null}

        {rules.length > 0 ? (
          <BudgetRulesAnalyticsPanel analytics={analytics} />
        ) : null}

        <BudgetRulesReviewBlock
          count={(reviewRuleCount ?? 0) + (reviewTransferCount ?? 0)}
          loading={reviewRuleCount == null || reviewTransferCount == null}
          unsortedCount={
            rules.length > 0 && analytics.totalTransactions > 0
              ? analytics.uncoveredCount
              : 0
          }
          onFindMore={openSuggestFromHistory}
        >
          <BudgetRulesZustandPanel
            key={zustand.ownerId}
            snapshot={zustand}
            rules={rules}
            chip={zustandChip}
            onAdjust={(suggestion) => {
              setAdjustDraft(suggestion);
              openCreate();
            }}
            onAccepted={() => void refresh()}
            onOpenSuggest={openSuggestFromHistory}
            onCountChange={setReviewRuleCount}
          />
          <OwnAccountTransferProposals
            onApplied={registerApplyUndo}
            onChanged={() => void refresh()}
            onCountChange={setReviewTransferCount}
          />
        </BudgetRulesReviewBlock>

        <BudgetRulesMatchOrderBanner
          count={matchOrderCount}
          ownerId={matchOrderOwnerId}
        />

        {rules.length > 0 ? (
          <section className="space-y-3" aria-label={autopilotCopy.listAria}>
            {exampleSource ? (
              <BudgetRulesExample
                label={autopilotCopy.example.label}
                sentence={autopilotCopy.example.sentence(
                  exampleSource.payee,
                  exampleSource.category,
                )}
                dismissAria={autopilotCopy.example.dismissAria}
              />
            ) : null}
            <BudgetRulesListToolbar
              listCopy={listCopy}
              categoryLabel={budgetCopy.categoryLabel}
              rules={rules}
              visibleCount={listedRules.length}
              totalCount={rules.length}
              hasActiveFilters={hasActiveFilters || showOnly != null}
              listFilter={listFilter}
              setListFilter={setListFilter}
              searchComposition={searchComposition}
              listSort={listSort}
              setListSort={setListSort}
              activeListFilter={activeListFilter}
              categoryOptions={categoryOptions}
              categoryCountMap={categoryCountMap}
              showOnly={showOnly}
              showOnlyOptions={showOnlyOptions}
              onShowOnlyChange={setShowOnly}
              clearFilters={clearFilters}
              rulesCountLabel={autopilotCopy.analytics.rulesCountLabel(
                rules.length,
              )}
            />

            {listedRules.length === 0 ? (
              <CaptainEmptyState
                variant="calm"
                picture={<Illustration name="search-no-results" />}
                title={listCopy.emptyFilteredTitle}
                description={listCopy.emptyFilteredDescription}
              >
                <Button
                  type="button"
                  variant="outline"
                  className={CAPTAIN_EMPTY_BTN_OUTLINE}
                  onClick={clearFilters}
                >
                  {listCopy.clearFilters}
                </Button>
              </CaptainEmptyState>
            ) : (
              <div>
                {ruleAudit ? <BudgetRulesAuditHeader /> : null}
                <DndContext
                  id="budget-rules-list"
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragStart={(event) => {
                    setActiveDragId(String(event.active.id));
                    handleDragStart();
                  }}
                  onDragEnd={handleDragEnd}
                  onDragCancel={handleDragCancel}
                >
                  <SortableContext
                    items={listedRules.map((rule) => rule.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    <ul
                      className={cn(
                        "list-none divide-y divide-border/30 p-0",
                        activeDragId || showCategoryGroups
                          ? "overflow-visible"
                          : "overflow-hidden",
                      )}
                      aria-label={autopilotCopy.listAria}
                    >
                      {ruleGroups.flatMap((group) => {
                        const header = showCategoryGroups ? (
                          <li
                            key={`category-${group.category}`}
                            // Pinned flush under the CaptainsBar: sticky insets
                            // count from .captain-main's padding box, so top is
                            // minus its padding-top (1.25 / 1.75 / 2rem). Opaque
                            // and edged so rows slide under it, not past it.
                            className="sticky -top-5 z-10 list-none border-y border-border/60 bg-[color-mix(in_srgb,var(--muted)_60%,var(--background))] shadow-[0_6px_12px_-10px_rgb(0_0_0/0.55)] md:-top-7 lg:-top-8"
                          >
                            <h3 className="flex items-center gap-2.5 px-3 py-1.5 text-base font-semibold leading-5 text-foreground sm:px-4 md:text-sm">
                              {/* The category's colour, once per group. */}
                              <BudgetCategoryTile
                                category={group.category}
                                flow={
                                  group.rules.every((r) => r.flow === "income")
                                    ? "income"
                                    : undefined
                                }
                                className="size-7"
                              />
                              <span className="min-w-0 truncate">
                                {budgetCopy.categoryLabel(group.category)}
                              </span>
                              <span className="captain-type-meta font-normal tabular-nums text-muted-foreground">
                                {group.rules.length}
                              </span>
                            </h3>
                          </li>
                        ) : null;
                        const cards = group.rules.map((rule) => {
                          const conflicts = summarizeBudgetRuleListConflicts(
                            rules,
                            rule.id,
                          );
                          const unused = zustand.unusedRuleIds.includes(
                            rule.id,
                          );
                          return (
                            <BudgetRuleCard
                              key={rule.id}
                              rule={rule}
                              showCategory={!showCategoryGroups}
                              rank={rankById.get(rule.id) ?? 0}
                              reordering={reordering}
                              reorderEnabled={reorderEnabled}
                              deleting={deletingId === rule.id}
                              testing={testingId === rule.id}
                              isPreviewOpen={previewRuleId === rule.id}
                              isHighlighted={highlightRuleId === rule.id}
                              previewMatches={
                                previewRuleId === rule.id ? previewMatches : []
                              }
                              previewTotalMatched={
                                previewRuleId === rule.id
                                  ? previewTotalMatched
                                  : null
                              }
                              exactDuplicateCount={conflicts.exactCount}
                              audit={ruleAudit?.[rule.id] ?? null}
                              takenByLabel={takenByLabelFor(rule.id)}
                              hasCrossFlowTwin={conflicts.hasCrossFlowTwin}
                              onTest={() => void handleTest(rule)}
                              onEdit={() => openEdit(rule)}
                              showDelete={
                                !isCashWithdrawalRuleNeedle(
                                  rule.payeeContains,
                                ) &&
                                (!unused || zustand.canWrite)
                              }
                              onDelete={() => {
                                if (unused) {
                                  if (zustand.canWrite) setConfirmUnused(rule);
                                  return;
                                }
                                setConfirmDelete(rule);
                              }}
                              onRemoveExactDuplicate={
                                conflicts.exactCount > 0
                                  ? () => openRemoveExactDuplicate(rule.id)
                                  : undefined
                              }
                              onApplySelected={(ids) =>
                                void handleApplySelected(rule, ids)
                              }
                              onOpenBulkApply={() => openBulkApply([rule.id])}
                              onOpenMatch={(match) =>
                                void handleOpenPreviewMatch(match)
                              }
                              openingMatchId={
                                previewRuleId === rule.id
                                  ? openingMatchId
                                  : null
                              }
                              applying={applyingId === rule.id}
                              rules={rules}
                              onPutAbove={(winnerId) =>
                                moveRuleAbove(rule.id, winnerId)
                              }
                              onShowRule={showRule}
                            />
                          );
                        });
                        return header ? [header, ...cards] : cards;
                      })}
                    </ul>
                  </SortableContext>
                </DndContext>
              </div>
            )}
          </section>
        ) : introDismissed ? (
          <CaptainEmptyState
            title={copy.rulesEmptyTitle}
            description={copy.rulesEmptyDescription}
          >
            <Button
              type="button"
              variant="gold"
              className={CAPTAIN_EMPTY_BTN_GOLD}
              onClick={openAdd}
              data-testid="budget-rules-empty-add"
            >
              <Plus className="size-4" aria-hidden />
              {autopilotCopy.newEntry}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={CAPTAIN_EMPTY_BTN_OUTLINE}
              onClick={() => openBankStatementImport()}
            >
              {budgetCopy.spendPage.importBankCsv}
            </Button>
            <Link href="/budget/spend" className={CAPTAIN_EMPTY_LINK_CLASS}>
              {copy.monthlyRecapActualsCta}
            </Link>
          </CaptainEmptyState>
        ) : null}

        {rules.length > 0 ? (
          <div className="border-t border-border/20 pt-1">
            <CaptainHelpTopicLink
              href={BUDGET_AUTOPILOT_HELP_HREF}
              label={autopilotCopy.analytics.title}
              ariaLabel={autopilotCopy.form.descriptionAria}
            />
          </div>
        ) : null}

        <BudgetRuleFormSheet
          open={formOpen}
          mode={editRule ? "edit" : "create"}
          rule={editRule}
          instanceId={formInstanceId}
          scratch={!editRule && adjustDraft == null}
          showApplyPast={!editRule && adjustDraft == null}
          initialPayee={editRule ? "" : (adjustDraft?.payeeContains ?? "")}
          initialCategory={editRule ? undefined : adjustDraft?.category}
          initialFlow={editRule ? undefined : adjustDraft?.flow}
          initialAmountMin={editRule ? null : (adjustDraft?.amountMin ?? null)}
          initialAmountMax={editRule ? null : (adjustDraft?.amountMax ?? null)}
          initialAmountMode={
            !editRule &&
            adjustDraft != null &&
            (adjustDraft.amountMin != null || adjustDraft.amountMax != null)
              ? "range"
              : "any"
          }
          createSource={
            !editRule && adjustDraft != null ? "suggestion" : undefined
          }
          onOpenChange={(open) => {
            handleFormOpenChange(open);
            if (!open) setAdjustDraft(null);
          }}
          onSaved={handleRuleSaved}
        />

        <BudgetTransactionMiniSheet
          open={previewMatchOpen && previewMatchRow != null}
          mode="edit"
          year={previewMatchPeriod.year}
          month={previewMatchPeriod.month}
          transaction={previewMatchRow}
          onOpenChange={handlePreviewMatchOpenChange}
          onSaved={(row) => void handlePreviewMatchSaved(row)}
        />

        <BudgetRulesApplySheet
          open={applySheetOpen}
          rules={rules}
          initialRuleIds={applySheetRuleIds}
          onOpenChange={(open) => {
            setApplySheetOpen(open);
            if (!open) setApplySheetRuleIds(null);
          }}
          onApplied={(result) => {
            registerApplyUndo(result.changes);
            void refresh();
          }}
        />

        <BudgetRulesSuggestSheet
          open={suggestOpen}
          source={suggestSource}
          onOpenChange={(open) => {
            setSuggestOpen(open);
            if (!open) setSuggestSource(null);
          }}
          onAccepted={(result) => {
            if (result.rules.length > 0) {
              setRules(sortBudgetRulesByPriority(result.rules));
            }
            void refresh();
          }}
        />

        <CaptainConfirmDialog
          open={confirmUnused != null}
          onOpenChange={(open) => {
            if (!open) setConfirmUnused(null);
          }}
          title={autopilotCopy.delete.title}
          description={
            confirmUnused
              ? unusedRuleConfirmMessage(confirmUnused.lastAppliedAt, {
                  never: zustandCopy("unusedNever"),
                  applied: (date) => zustandCopy("unusedApplied", { date }),
                })
              : null
          }
          cancelLabel={budgetCopy.form.cancel}
          confirmLabel={autopilotCopy.delete.confirm}
          variant="destructive"
          loading={confirmUnused != null && deletingId === confirmUnused.id}
          onConfirm={() => {
            if (confirmUnused) {
              void handleDeleteUnused(
                confirmUnused,
                zustandCopy("unusedUndo"),
              ).finally(() => setConfirmUnused(null));
            }
          }}
        />

        <CaptainConfirmDialog
          open={confirmDelete != null}
          onOpenChange={(open) => {
            if (!open) setConfirmDelete(null);
          }}
          title={autopilotCopy.delete.title}
          description={
            confirmDelete
              ? autopilotCopy.delete.description(confirmDelete.payeeContains)
              : null
          }
          cancelLabel={budgetCopy.form.cancel}
          confirmLabel={autopilotCopy.delete.confirm}
          variant="destructive"
          loading={confirmDelete != null && deletingId === confirmDelete.id}
          onConfirm={() => {
            if (confirmDelete) {
              void handleDelete(confirmDelete.id).finally(() =>
                setConfirmDelete(null),
              );
            }
          }}
        />

        <CaptainConfirmDialog
          open={confirmDuplicateRemove != null}
          onOpenChange={(open) => {
            if (!open) setConfirmDuplicateRemove(null);
          }}
          title={autopilotCopy.duplicateRemoveConfirmTitle}
          description={
            confirmDuplicateRemove
              ? autopilotCopy.duplicateRemoveConfirmDescription(
                  confirmDuplicateRemove.remove.payeeContains,
                  confirmDuplicateRemove.keep.payeeContains,
                )
              : null
          }
          cancelLabel={budgetCopy.form.cancel}
          confirmLabel={autopilotCopy.duplicateRemoveConfirm}
          variant="destructive"
          loading={
            confirmDuplicateRemove != null &&
            deletingId === confirmDuplicateRemove.remove.id
          }
          onConfirm={() => {
            if (confirmDuplicateRemove) {
              void handleRemoveExactDuplicate(
                confirmDuplicateRemove.remove.id,
              ).finally(() => setConfirmDuplicateRemove(null));
            }
          }}
        />

        <BudgetRulesDuplicatesSheet
          open={duplicatesSheetOpen}
          rules={rules}
          deletingId={deletingId}
          onOpenChange={setDuplicatesSheetOpen}
          onRemoveDuplicate={handleRemoveExactDuplicate}
        />
      </div>
    </CaptainPageShell>
  );
}
