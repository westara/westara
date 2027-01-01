"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import {
  BudgetRulesReviewRow,
  REVIEW_ROW_ACTION_PRIMARY,
  useReviewActionLabel,
} from "@/components/captain/budget/budget-rules-review-block";
import { Button } from "@/components/ui/button";
import { isCashWithdrawalRuleNeedle } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import { budgetRuleSuggestDedupeKey } from "@/lib/captain/budget/budget-rule-conflicts-shared";
import {
  acceptBudgetRuleSuggestionsClient,
  suggestBudgetRulesClient,
} from "@/lib/captain/budget/budget-rules-client-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import {
  dismissRuleSuggestion,
  readSuggestDismissals,
  subscribeSuggestDismiss,
} from "@/lib/captain/budget/budget-rules-suggest-dismiss-shared";
import type { BudgetRuleSuggestion } from "@/lib/captain/budget/budget-rules-suggest-engine-shared";
import {
  type BudgetRulesZustandChip,
  type BudgetRulesZustandSnapshot,
  suggestionCanTakeOver,
  suggestionOverlap,
  suggestionShowsAiChip,
  zustandSuggestionCards,
} from "@/lib/captain/budget/budget-rules-zustand-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { formatMessage } from "@/lib/i18n/message-format";

type BudgetRulesZustandPanelProps = {
  snapshot: BudgetRulesZustandSnapshot;
  rules: readonly BudgetRuleRow[];
  chip: BudgetRulesZustandChip | null;
  onAdjust: (suggestion: BudgetRuleSuggestion) => void;
  onAccepted: () => void;
  onOpenSuggest: () => void;
  /** Visible suggestions, for the shared "To review" total. */
  /** null until the first answer, so "To review" can hold its space. */
  onCountChange: (count: number | null) => void;
};

function categoryLabelFor(
  t: { has?: (key: string) => boolean; (key: string): string },
  category: string,
): string {
  if (typeof t.has === "function" && t.has(category)) return t(category);
  return category;
}

/**
 * Rule-suggestion rows inside the Rules page "To review" panel: payee →
 * category suggestions that become rules for future bookings.
 */
export function BudgetRulesZustandPanel({
  snapshot,
  rules,
  chip,
  onAdjust,
  onAccepted,
  onOpenSuggest,
  onCountChange,
}: BudgetRulesZustandPanelProps) {
  const t = useTranslations("budget.autopilot.zustand");
  const review = useTranslations("budget.autopilot.review");
  const actionLabel = useReviewActionLabel();
  const categories = useTranslations("budget.categories");
  const [rows, setRows] = useState<BudgetRuleSuggestion[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [portemonnaieAccountId, setPortemonnaieAccountId] = useState<
    string | null
  >(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const dismissStamp = useSyncExternalStore(
    subscribeSuggestDismiss,
    () => {
      const map = readSuggestDismissals(
        window.localStorage,
        snapshot.ownerId,
        new Date(),
      );
      return Object.keys(map).sort().join("\n");
    },
    () => "",
  );
  const hidden = useMemo(
    () => new Set(dismissStamp.split("\n").filter((key) => key.length > 0)),
    [dismissStamp],
  );
  const ownerIds = useMemo(() => {
    const ids = new Set(snapshot.ownerRuleIds);
    return ids;
  }, [snapshot.ownerRuleIds]);
  const ownerRules = useMemo(
    () => rules.filter((rule) => ownerIds.has(rule.id)),
    [ownerIds, rules],
  );

  useEffect(() => {
    if (!snapshot.suggestionsEnabled) return;
    if (snapshot.ownerRuleCount === 0 && snapshot.scored === 0) return;
    let cancelled = false;
    void suggestBudgetRulesClient({ source: "history" })
      .then((result) => {
        if (cancelled) return;
        setRows(result.suggestions);
        setPortemonnaieAccountId(result.portemonnaieAccountId);
        setLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setRows([]);
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [snapshot.ownerRuleCount, snapshot.scored, snapshot.suggestionsEnabled]);

  const visible = rows.filter(
    (row) =>
      row.action !== "skip" &&
      !hidden.has(budgetRuleSuggestDedupeKey(row.payeeContains, row.flow)),
  );
  const noHistory = snapshot.ownerRuleCount === 0 && snapshot.scored === 0;
  const visibleCount = noHistory ? 0 : visible.length;
  const waiting = snapshot.suggestionsEnabled && !noHistory && !loaded;
  useEffect(() => {
    onCountChange(waiting ? null : visibleCount);
  }, [onCountChange, visibleCount, waiting]);
  if (visibleCount === 0) return null;

  async function accept(row: BudgetRuleSuggestion) {
    const key = budgetRuleSuggestDedupeKey(row.payeeContains, row.flow);
    setBusyKey(key);
    try {
      const intoTin =
        isCashWithdrawalRuleNeedle(row.payeeContains) &&
        Boolean(portemonnaieAccountId);
      await acceptBudgetRuleSuggestionsClient({
        suggestions: [
          {
            action: "create",
            payeeContains: row.payeeContains,
            amountMin: row.amountMin ?? null,
            amountMax: row.amountMax ?? null,
            category: intoTin ? BUDGET_ACCOUNT_TRANSFER_CATEGORY : row.category,
            flow: intoTin ? "expense" : row.flow,
            priority: row.priority,
            rationale: row.rationale,
            matchPreviewCount: row.matchPreviewCount,
            confidence: row.confidence,
            clusterId: row.clusterId,
            displayPayee: null,
            destinationAccountId: intoTin ? portemonnaieAccountId : null,
            hostAccountIds: row.hostAccountIds,
          },
        ],
        applyToPast: false,
      });
      setRows((current) =>
        current.filter(
          (item) =>
            budgetRuleSuggestDedupeKey(item.payeeContains, item.flow) !== key,
        ),
      );
      toast.success(t("saved"));
      onAccepted();
    } catch {
      toast.error(t("failed"));
    } finally {
      setBusyKey(null);
    }
  }

  const cards = zustandSuggestionCards(visible, chip === "suggestions");

  return (
    <>
      {cards.map((row) => {
        const key = budgetRuleSuggestDedupeKey(row.payeeContains, row.flow);
        const takeover =
          snapshot.canWrite && suggestionCanTakeOver(row, ownerRules);
        const overlap = suggestionOverlap(row, ownerRules);
        const names = (overlap?.ids ?? [])
          .map((id) => ownerRules.find((rule) => rule.id === id)?.payeeContains)
          .filter((name): name is string => Boolean(name));
        const category = categoryLabelFor(categories, row.category);
        const fromModel = suggestionShowsAiChip(row.origin);
        // "1 booking" vs "12 bookings" without a rule yet.
        const meta = formatMessage(
          review.raw(row.matchPreviewCount === 1 ? "ruleMetaOne" : "ruleMeta"),
          {
            count: String(row.matchPreviewCount),
          },
        );
        const target = formatMessage(review.raw("ruleTarget"), {
          payee: row.payeeContains,
          category,
        });
        const dismiss = () =>
          dismissRuleSuggestion(
            window.localStorage,
            snapshot.ownerId,
            row.payeeContains,
            row.flow,
            new Date(),
          );
        return (
          <BudgetRulesReviewRow
            key={key}
            {...(fromModel ? { "data-ai-generated": "true" as const } : {})}
            data-testid="budget-rules-review-rule"
            tile={
              <BudgetCategoryTile category={row.category} flow={row.flow} />
            }
            title={
              <>
                <span translate="no">{row.payeeContains}</span>
                <span
                  className="px-1 font-normal text-muted-foreground"
                  aria-hidden
                >
                  →
                </span>
                <span className="font-medium">{category}</span>
              </>
            }
            meta={fromModel ? `${meta} · ${t("aiChip")}` : meta}
            primary={
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={REVIEW_ROW_ACTION_PRIMARY}
                disabled={busyKey === key}
                aria-label={actionLabel(
                  takeover ? review("createRule") : t("adjust"),
                  target,
                )}
                onClick={() => (takeover ? void accept(row) : onAdjust(row))}
              >
                {takeover ? review("createRule") : t("adjust")}
              </Button>
            }
            menuLabel={actionLabel(review("more"), target)}
            menu={[
              ...(takeover
                ? [{ label: t("adjust"), onSelect: () => onAdjust(row) }]
                : []),
              {
                label: review("notNow"),
                note: review("notNowHint"),
                onSelect: dismiss,
              },
            ]}
          >
            {overlap && names.length > 0 ? (
              <p className="mt-1 ps-11 captain-type-meta text-muted-foreground">
                {overlap.total > names.length
                  ? formatMessage(t.raw("overlapMore"), {
                      payee: names.join(", "),
                      extra: String(overlap.total - names.length),
                    })
                  : formatMessage(t.raw("overlap"), {
                      payee: names.join(", "),
                    })}
              </p>
            ) : null}
          </BudgetRulesReviewRow>
        );
      })}
      {visible.length > cards.length ? (
        <li className="list-none border-b border-border/30 py-1">
          <button
            type="button"
            className="captain-focus-ring captain-touch inline-flex min-h-11 items-center text-base text-muted-foreground underline-offset-4 hover:text-foreground hover:underline md:text-sm"
            onClick={onOpenSuggest}
          >
            {formatMessage(t.raw("allSuggestions"), {
              n: String(visible.length),
            })}
          </button>
        </li>
      ) : null}
    </>
  );
}
