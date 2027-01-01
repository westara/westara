"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { Button } from "@/components/ui/button";
import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import type {
  BudgetRuleApplyChange,
  BudgetRuleApplyPlanItem,
} from "@/lib/captain/budget/budget-rules-apply-plan-shared";
import {
  seedBudgetRulesApplySelection,
  setAllIds,
  toggleIdInSet,
} from "@/lib/captain/budget/budget-rules-apply-plan-shared";
import { applyBudgetRulesBulkClient } from "@/lib/captain/budget/budget-rules-client-shared";
import { budgetRuleMatchPreviewDisplay } from "@/lib/captain/budget/budget-rules-preview-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import { showCaptainResultToast } from "@/lib/captain/toast/captain-result-toast";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

const CHECKBOX_CLASS =
  "size-4 shrink-0 rounded border-border accent-[var(--captain-gold)]";

type BudgetRulesApplySheetProps = {
  open: boolean;
  rules: BudgetRuleRow[];
  initialRuleIds?: string[] | null;
  onOpenChange: (open: boolean) => void;
  onApplied: (result: {
    updated: number;
    changes: BudgetRuleApplyChange[];
  }) => void;
};

function BudgetRulesApplySheetBody({
  rules,
  initialRuleIds,
  onOpenChange,
  onApplied,
}: {
  rules: BudgetRuleRow[];
  initialRuleIds?: string[] | null;
  onOpenChange: (open: boolean) => void;
  onApplied: (result: {
    updated: number;
    changes: BudgetRuleApplyChange[];
  }) => void;
}) {
  const formId = useId();
  const router = useRouter();
  const autopilotCopy = useBudgetAutopilotCopy();
  const budgetCopy = useBudgetCopy();
  const { money } = useFormatBaseMoney();
  const bulk = autopilotCopy.bulkApply;

  const allRuleIds = useMemo(() => rules.map((r) => r.id), [rules]);
  const [selectedRuleIds, setSelectedRuleIds] = useState<Set<string>>(() =>
    seedBudgetRulesApplySelection(allRuleIds, initialRuleIds),
  );
  const [proposed, setProposed] = useState<BudgetRuleApplyPlanItem[]>([]);
  const [totalProposed, setTotalProposed] = useState(0);
  const [byRuleCounts, setByRuleCounts] = useState<Map<string, number>>(
    () => new Map(),
  );
  const [selectedTxIds, setSelectedTxIds] = useState<Set<string>>(new Set());
  const [loadingPlan, setLoadingPlan] = useState(false);
  const [applying, setApplying] = useState(false);

  const selectedRuleIdsList = useMemo(
    () => [...selectedRuleIds],
    [selectedRuleIds],
  );

  useEffect(() => {
    let cancelled = false;
    const handle = window.setTimeout(() => {
      void (async () => {
        if (selectedRuleIdsList.length === 0) {
          if (!cancelled) {
            setProposed([]);
            setTotalProposed(0);
            setByRuleCounts(new Map());
            setSelectedTxIds(new Set());
            setLoadingPlan(false);
          }
          return;
        }
        await withBusy(
          setLoadingPlan,
          async () => {
            try {
              const result = await applyBudgetRulesBulkClient({
                ruleIds: selectedRuleIdsList,
                dryRun: true,
                limit: 150,
              });
              if (cancelled) return;
              const items = result.proposed ?? [];
              setProposed(items);
              setTotalProposed(result.totalProposed ?? items.length);
              setByRuleCounts(
                new Map(
                  (result.byRule ?? []).map((row) => [row.ruleId, row.count]),
                ),
              );
              setSelectedTxIds(
                setAllIds(
                  items.map((item) => item.transactionId),
                  true,
                ),
              );
            } catch {
              if (!cancelled) {
                toast.error(bulk.loadFailed);
                setProposed([]);
                setTotalProposed(0);
                setByRuleCounts(new Map());
                setSelectedTxIds(new Set());
              }
            }
          },
          { shouldClear: () => !cancelled },
        );
      })();
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [selectedRuleIdsList, bulk.loadFailed]);

  const selectedCount = selectedTxIds.size;
  const ruleRows = useMemo(
    () =>
      [...rules].sort(
        (a, b) =>
          b.priority - a.priority ||
          a.payeeContains.localeCompare(b.payeeContains),
      ),
    [rules],
  );

  async function handleApply() {
    if (selectedCount === 0 || selectedRuleIds.size === 0) return;
    await withBusy(setApplying, async () => {
      try {
        const result = await applyBudgetRulesBulkClient({
          ruleIds: [...selectedRuleIds],
          transactionIds: [...selectedTxIds],
          dryRun: false,
        });
        onOpenChange(false);
        const changes = result.changes ?? [];
        onApplied({
          updated: result.updated,
          changes,
        });
        // Parent registers undo when changes exist — avoid stacked success toast.
        if (changes.length > 0) {
          return;
        }
        if (result.updated === 0) {
          toast.success(bulk.successNone);
        } else {
          showCaptainResultToast(
            {
              tone: "success",
              title:
                result.updated === 1
                  ? bulk.successOne
                  : bulk.successMany(result.updated),
              actionLabel: bulk.viewActuals,
            },
            { onAction: () => router.push("/budget/spend") },
          );
        }
      } catch {
        toast.error(autopilotCopy.toast.applyFailed);
      }
    });
  }

  return (
    <>
      <BudgetSheetHeader title={bulk.title} subtitle={bulk.subtitle} />
      <BudgetSheetBody className="gap-4">
        <section aria-labelledby={`${formId}-rules`}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3
              id={`${formId}-rules`}
              className="captain-type-label text-muted-foreground"
            >
              {bulk.rulesStep}
            </h3>
            <div className="flex gap-3">
              <button
                type="button"
                className="captain-type-meta text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                onClick={() => setSelectedRuleIds(setAllIds(allRuleIds, true))}
              >
                {bulk.selectAllRules}
              </button>
              <button
                type="button"
                className="captain-type-meta text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                onClick={() => setSelectedRuleIds(new Set())}
              >
                {bulk.selectNoneRules}
              </button>
            </div>
          </div>
          {initialRuleIds != null &&
          initialRuleIds.length > 0 &&
          initialRuleIds.length < rules.length ? (
            <p className="mb-2 captain-type-meta text-muted-foreground">
              {bulk.seededFromFiltersHint}
            </p>
          ) : null}
          <ul className="list-none divide-y divide-border/40 overflow-hidden rounded-xl border border-border/50 bg-card/30 p-0">
            {ruleRows.map((rule) => {
              const checked = selectedRuleIds.has(rule.id);
              const openCount = byRuleCounts.get(rule.id);
              return (
                <li key={rule.id}>
                  <label
                    className={cn(
                      "flex cursor-pointer items-start gap-2.5 px-3 py-2.5 transition-colors",
                      checked
                        ? "bg-[color-mix(in_srgb,var(--captain-gold)_5%,transparent)]"
                        : "hover:bg-muted/15",
                    )}
                  >
                    <input
                      type="checkbox"
                      className={cn(CHECKBOX_CLASS, "mt-0.5")}
                      checked={checked}
                      onChange={(e) =>
                        setSelectedRuleIds((prev) =>
                          toggleIdInSet(prev, rule.id, e.target.checked),
                        )
                      }
                    />
                    <BudgetCategoryTile
                      category={rule.category}
                      flow={rule.flow}
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className="block truncate text-sm font-medium text-foreground sm:text-[15px]"
                        translate="no"
                      >
                        {rule.payeeContains}
                      </span>
                      <span className="mt-0.5 block captain-type-meta text-muted-foreground">
                        <span translate="no">
                          {budgetCopy.categoryDisplayLabel(rule.category)}
                        </span>
                        {" · "}
                        {autopilotCopy.flowLabel(rule.flow)}
                        {!loadingPlan && openCount != null
                          ? ` · ${
                              openCount > 0
                                ? bulk.ruleOpenMatches(openCount)
                                : bulk.ruleNoOpenMatches
                            }`
                          : null}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby={`${formId}-matches`}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3
              id={`${formId}-matches`}
              className="captain-type-label text-muted-foreground"
            >
              {bulk.matchesStep}
            </h3>
            {!loadingPlan && proposed.length > 0 ? (
              <div className="flex gap-3">
                <button
                  type="button"
                  className="captain-type-meta text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  onClick={() =>
                    setSelectedTxIds(
                      setAllIds(
                        proposed.map((p) => p.transactionId),
                        true,
                      ),
                    )
                  }
                >
                  {bulk.selectAllMatches}
                </button>
                <button
                  type="button"
                  className="captain-type-meta text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  onClick={() => setSelectedTxIds(new Set())}
                >
                  {bulk.selectNoneMatches}
                </button>
              </div>
            ) : null}
          </div>

          {loadingPlan ? (
            <p className="flex items-center gap-2 captain-type-meta text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              {bulk.loadingPlan}
            </p>
          ) : selectedRuleIds.size === 0 ? (
            <p className="captain-type-meta text-muted-foreground">
              {bulk.confirmZero}
            </p>
          ) : proposed.length === 0 ? (
            <p className="captain-type-meta text-muted-foreground">
              {bulk.planEmpty}
            </p>
          ) : (
            <>
              <p className="mb-2 captain-type-meta text-muted-foreground">
                {totalProposed > proposed.length
                  ? bulk.planSummaryTruncated(proposed.length, totalProposed)
                  : bulk.planSummary(totalProposed)}
              </p>
              <ul className="list-none divide-y divide-border/40 overflow-hidden rounded-xl border border-border/50 p-0">
                {proposed.map((item) => {
                  const checked = selectedTxIds.has(item.transactionId);
                  const preview = budgetRuleMatchPreviewDisplay(
                    item.payee,
                    item.rulePayeeContains,
                  );
                  return (
                    <li key={item.transactionId}>
                      <label
                        className={cn(
                          "flex cursor-pointer items-start gap-2.5 px-3 py-2.5 transition-colors",
                          checked ? "bg-card/40" : "bg-muted/10 opacity-70",
                        )}
                      >
                        <input
                          type="checkbox"
                          className={cn(CHECKBOX_CLASS, "mt-1")}
                          checked={checked}
                          onChange={(e) =>
                            setSelectedTxIds((prev) =>
                              toggleIdInSet(
                                prev,
                                item.transactionId,
                                e.target.checked,
                              ),
                            )
                          }
                        />
                        <BudgetCategoryTile
                          category={item.toCategory}
                          flow={item.toFlow}
                        />
                        <span className="min-w-0 flex-1 space-y-0.5">
                          <span className="flex min-w-0 items-start justify-between gap-2">
                            <span
                              className="min-w-0 truncate text-sm font-medium text-foreground"
                              translate="no"
                              title={item.payee}
                            >
                              {preview.title || item.payee}
                            </span>
                            <span className="shrink-0 font-mono text-sm tabular-nums text-foreground">
                              {money(item.amount)}
                            </span>
                          </span>
                          {preview.matchSnippet ? (
                            <span
                              className="block min-w-0 truncate captain-type-meta text-muted-foreground/80"
                              title={item.payee}
                              translate="no"
                            >
                              {preview.matchSnippet}
                            </span>
                          ) : null}
                          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 captain-type-meta text-muted-foreground">
                            <span
                              className="shrink-0 tabular-nums text-muted-foreground/80"
                              translate="no"
                            >
                              {item.date}
                            </span>
                            <span
                              className="text-muted-foreground/35"
                              aria-hidden
                            >
                              ·
                            </span>
                            <span className="min-w-0 truncate">
                              {bulk.fromTo(
                                budgetCopy.categoryDisplayLabel(
                                  item.fromCategory,
                                ),
                                budgetCopy.categoryDisplayLabel(
                                  item.toCategory,
                                ),
                              )}
                            </span>
                            <span
                              className="text-muted-foreground/35"
                              aria-hidden
                            >
                              ·
                            </span>
                            <span
                              className="min-w-0 truncate text-muted-foreground/75"
                              translate="no"
                            >
                              {bulk.ruleLabel(item.rulePayeeContains)}
                            </span>
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      </BudgetSheetBody>

      <BudgetSheetFooter>
        <CaptainDecisionRow>
          <Button
            type="button"
            variant="outline"
            className="captain-touch h-10 w-full"
            disabled={applying}
            onClick={() => onOpenChange(false)}
          >
            {bulk.cancel}
          </Button>
          <Button
            variant="gold"
            type="button"
            className="captain-touch h-10 w-full gap-1.5 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
            disabled={applying || selectedCount === 0 || loadingPlan}
            onClick={() => void handleApply()}
          >
            {applying ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                {bulk.applying}
              </>
            ) : selectedCount === 0 ? (
              bulk.confirmZero
            ) : (
              bulk.confirm(selectedCount)
            )}
          </Button>
        </CaptainDecisionRow>
        <p className="text-center captain-type-meta text-muted-foreground">
          <Link
            href="/budget/spend"
            className="underline-offset-2 hover:text-foreground hover:underline"
          >
            {bulk.viewActuals}
          </Link>
        </p>
      </BudgetSheetFooter>
    </>
  );
}

export function BudgetRulesApplySheet({
  open,
  rules,
  initialRuleIds,
  onOpenChange,
  onApplied,
}: BudgetRulesApplySheetProps) {
  const bodyKey = [
    open ? "open" : "closed",
    ...(initialRuleIds ?? ["all"]),
  ].join("|");

  return (
    <BudgetSheet open={open} onOpenChange={onOpenChange} wide dismiss="drag">
      {open ? (
        <BudgetRulesApplySheetBody
          key={bodyKey}
          rules={rules}
          initialRuleIds={initialRuleIds}
          onOpenChange={onOpenChange}
          onApplied={onApplied}
        />
      ) : null}
    </BudgetSheet>
  );
}
