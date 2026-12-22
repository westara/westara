"use client";

import {
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { BudgetRulesSuggestSheetSource } from "@/components/captain/budget/budget-rules-suggest-sheet";
import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useCaptainSearchQuery } from "@/hooks/use-captain-search-query";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useUndoStack } from "@/hooks/use-undo-stack";
import { parseBudgetPeriodFromIsoDate } from "@/lib/captain/budget/budget-period-shared";
import {
  groupExactDuplicateBudgetRules,
  resolveBudgetRuleDuplicateRemoval,
} from "@/lib/captain/budget/budget-rule-conflicts-shared";
import { budgetRuleOrderAbove } from "@/lib/captain/budget/budget-rule-detail-shared";
import type { BudgetRulesAnalytics } from "@/lib/captain/budget/budget-rules-analytics-shared";
import type { BudgetRuleApplyChange } from "@/lib/captain/budget/budget-rules-apply-plan-shared";
import {
  applyBudgetRuleToPastClient,
  createBudgetRuleClient,
  deleteBudgetRuleClient,
  fetchBudgetRules,
  fetchBudgetRulesAnalytics,
  reorderBudgetRulesClient,
  restoreUnusedBudgetRuleClient,
  testBudgetRuleClient,
} from "@/lib/captain/budget/budget-rules-client-shared";
import {
  BUDGET_RULES_LIST_DEFAULT_FILTER,
  BUDGET_RULES_LIST_VIEW_STORAGE_KEY,
  type BudgetRulesListFilter,
  type BudgetRulesListSort,
  budgetRulesListHasActiveFilters,
  categoriesInBudgetRules,
  categoryCountsInBudgetRules,
  filterAndSortBudgetRules,
  getBudgetRulesListViewClientSnapshot,
  getBudgetRulesListViewServerSnapshot,
  normalizeBudgetRulesSearchQuery,
  overlappingBudgetRuleIds,
  reconcileBudgetRulesCategoryFilter,
  rememberBudgetRulesListViewSnapshot,
  sortBudgetRuleCategoriesByLabel,
} from "@/lib/captain/budget/budget-rules-filter-shared";
import { budgetRuleHistoryToReload } from "@/lib/captain/budget/budget-rules-preview-shared";
import {
  type BudgetRuleRow,
  type BudgetRuleTestTransaction,
  prioritiesForReorder,
  sortBudgetRulesByPriority,
} from "@/lib/captain/budget/budget-rules-shared";
import {
  reapplyBudgetRuleApplyChanges,
  restoreBudgetRuleApplyChanges,
} from "@/lib/captain/budget/budget-rules-undo-shared";
import { unusedRuleSnapshot } from "@/lib/captain/budget/budget-rules-unused-restore-shared";
import { fetchBudgetTransaction } from "@/lib/captain/budget/budget-transactions-client-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { LOAN_OBLIGATION_CHANGED_EVENT } from "@/lib/captain/contracts/loan-obligation-links-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy, withBusyKey } from "@/lib/react/with-busy-shared";

export type UseBudgetRulesClientArgs = {
  initialRules: BudgetRuleRow[];
  initialAnalytics: BudgetRulesAnalytics;
  deepLinkRuleId?: string | null;
  deepLinkEdit?: boolean;
  deepLinkFocus?: boolean;
};

export function useBudgetRulesClient({
  initialRules,
  initialAnalytics,
  deepLinkRuleId = null,
  deepLinkEdit = false,
  deepLinkFocus = true,
}: UseBudgetRulesClientArgs) {
  const copy = useFamilyWealthCopy();
  const budgetCopy = useBudgetCopy();
  const autopilotCopy = useBudgetAutopilotCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const listCopy = autopilotCopy.list;
  const { push: pushUndo } = useUndoStack();

  const [confirmDelete, setConfirmDelete] = useState<BudgetRuleRow | null>(
    null,
  );
  const [confirmDuplicateRemove, setConfirmDuplicateRemove] = useState<{
    keep: BudgetRuleRow;
    remove: BudgetRuleRow;
  } | null>(null);
  const [duplicatesSheetOpen, setDuplicatesSheetOpen] = useState(false);
  const [rules, setRules] = useState(() =>
    sortBudgetRulesByPriority(initialRules),
  );
  const [analytics, setAnalytics] = useState(initialAnalytics);
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [formInstanceId, setFormInstanceId] = useState(0);
  const [editRule, setEditRule] = useState<BudgetRuleRow | null>(null);
  const [previewRuleId, setPreviewRuleId] = useState<string | null>(null);
  const [previewMatches, setPreviewMatches] = useState<
    Awaited<ReturnType<typeof testBudgetRuleClient>>["matches"]
  >([]);
  const [previewTotalMatched, setPreviewTotalMatched] = useState<number | null>(
    null,
  );
  const previewRuleIdRef = useRef(previewRuleId);
  const [previewMatchRow, setPreviewMatchRow] =
    useState<BudgetTransactionRow | null>(null);
  const [previewMatchOpen, setPreviewMatchOpen] = useState(false);
  const [openingMatchId, setOpeningMatchId] = useState<string | null>(null);
  const openMatchGenRef = useRef(0);
  const [applyingId, setApplyingId] = useState<string | null>(null);

  const listView = useSyncExternalStore(
    () => () => {},
    getBudgetRulesListViewClientSnapshot,
    getBudgetRulesListViewServerSnapshot,
  );
  const [listFilter, setListFilter] = useState<BudgetRulesListFilter>(
    BUDGET_RULES_LIST_DEFAULT_FILTER,
  );
  const rulesSearch = useCaptainSearchQuery(listFilter.query, {
    onDraft: (value) => {
      setListFilter((prev) =>
        prev.query === value ? prev : { ...prev, query: value },
      );
    },
  });
  const [listSort, setListSort] = useState<BudgetRulesListSort>("category");
  const [listViewApplied, setListViewApplied] = useState(false);
  if (listView && !listViewApplied) {
    setListViewApplied(true);
    if (listView.filter) setListFilter(listView.filter);
    if (listView.sort) {
      setListSort(listView.sort === "priority" ? "category" : listView.sort);
    }
  }
  const [applySheetOpen, setApplySheetOpen] = useState(false);
  const [applySheetRuleIds, setApplySheetRuleIds] = useState<string[] | null>(
    null,
  );
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestSource, setSuggestSource] =
    useState<BudgetRulesSuggestSheetSource | null>(null);

  const openSuggestFromHistory = useCallback(() => {
    setSuggestSource({ kind: "history" });
    setSuggestOpen(true);
  }, []);

  const deepLinkOpenedRef = useRef<string | null>(null);
  const [highlightRuleId, setHighlightRuleId] = useState<string | null>(null);

  const priorityOrdered = useMemo(
    () => sortBudgetRulesByPriority(rules),
    [rules],
  );
  const rankById = useMemo(() => {
    const map = new Map<string, number>();
    priorityOrdered.forEach((rule, index) => {
      map.set(rule.id, index + 1);
    });
    return map;
  }, [priorityOrdered]);

  const activeListFilter = useMemo(
    () => reconcileBudgetRulesCategoryFilter(rules, listFilter),
    [listFilter, rules],
  );

  const visibleRules = useMemo(
    () =>
      filterAndSortBudgetRules(
        rules,
        {
          category: activeListFilter.category,
          flow: activeListFilter.flow,
          overlapsOnly: activeListFilter.overlapsOnly,
          query: rulesSearch.deferredQuery,
        },
        listSort,
        analytics.ruleAudit,
      ),
    [
      analytics.ruleAudit,
      activeListFilter.category,
      activeListFilter.flow,
      activeListFilter.overlapsOnly,
      listSort,
      rules,
      rulesSearch.deferredQuery,
    ],
  );

  const categoryCountMap = useMemo(
    () => categoryCountsInBudgetRules(rules, activeListFilter.flow),
    [activeListFilter.flow, rules],
  );
  const formatLocale = useFormatLocale();
  const categoryOptions = useMemo(
    () =>
      sortBudgetRuleCategoriesByLabel(
        categoriesInBudgetRules(rules, activeListFilter.flow),
        budgetCopy.categoryLabel,
        formatLocale,
      ),
    [activeListFilter.flow, budgetCopy.categoryLabel, formatLocale, rules],
  );
  const overlapCount = useMemo(() => {
    const ids = overlappingBudgetRuleIds(rules);
    if (ids.size === 0) return 0;
    return rules.filter((rule) => {
      if (!ids.has(rule.id)) return false;
      if (
        activeListFilter.flow !== "all" &&
        rule.flow !== activeListFilter.flow
      ) {
        return false;
      }
      if (
        activeListFilter.category != null &&
        rule.category !== activeListFilter.category
      ) {
        return false;
      }
      return true;
    }).length;
  }, [activeListFilter.category, activeListFilter.flow, rules]);

  const hasActiveFilters = budgetRulesListHasActiveFilters(activeListFilter);
  const reorderEnabled = listSort === "priority" && !hasActiveFilters;

  useEffect(() => {
    const state = { filter: activeListFilter, sort: listSort };
    try {
      sessionStorage.setItem(
        BUDGET_RULES_LIST_VIEW_STORAGE_KEY,
        JSON.stringify(state),
      );
      rememberBudgetRulesListViewSnapshot(state);
    } catch {
      // private mode / quota — preferences are optional
    }
  }, [activeListFilter, listSort]);

  const searchActive = Boolean(
    normalizeBudgetRulesSearchQuery(activeListFilter.query),
  );

  useEffect(() => {
    previewRuleIdRef.current = previewRuleId;
  }, [previewRuleId]);

  const refreshAnalytics = useCallback(async () => {
    try {
      const next = await fetchBudgetRulesAnalytics({ window: "recent" });
      setAnalytics(next);
    } catch {
      // Analytics are supplementary — rules list refresh still matters.
    }
  }, []);

  const refresh = useCallback(async (): Promise<BudgetRuleRow[] | null> => {
    return withBusy(setLoading, async () => {
      try {
        const nextRules = await fetchBudgetRules();
        setRules(sortBudgetRulesByPriority(nextRules));
        await refreshAnalytics();
        return nextRules;
      } catch (err) {
        toastCaptainError(autopilotCopy.toast.refreshFailed, err);
        return null;
      }
    });
  }, [autopilotCopy.toast.refreshFailed, refreshAnalytics, toastCaptainError]);

  useEffect(() => {
    const onChange = () => {
      void refresh();
    };
    window.addEventListener(LOAN_OBLIGATION_CHANGED_EVENT, onChange);
    return () => {
      window.removeEventListener(LOAN_OBLIGATION_CHANGED_EVENT, onChange);
    };
  }, [refresh]);

  const loadPreview = useCallback(
    async (
      rule: BudgetRuleRow,
      options?: { announceEmpty?: boolean },
    ): Promise<boolean> => {
      const switchingRule = previewRuleIdRef.current !== rule.id;
      setPreviewRuleId(rule.id);
      setPreviewTotalMatched(null);
      if (switchingRule) setPreviewMatches([]);
      return withBusyKey(setTestingId, rule.id, async () => {
        try {
          const result = await testBudgetRuleClient({
            payeeContains: rule.payeeContains,
            amountMin: rule.amountMin,
            amountMax: rule.amountMax,
            category: rule.category,
            flow: rule.flow,
            // The detail panel splits these into not applied / taken / sorted.
            limit: 50,
          });
          setPreviewMatches(result.matches);
          setPreviewTotalMatched(result.totalMatched ?? result.matches.length);
          if (options?.announceEmpty && result.matches.length === 0) {
            toast.message(copy.rulesToastNoMatch);
          }
          return true;
        } catch (err) {
          toastCaptainError(autopilotCopy.toast.testFailed, err);
          setPreviewRuleId(null);
          setPreviewTotalMatched(null);
          return false;
        }
      });
    },
    [autopilotCopy.toast.testFailed, copy.rulesToastNoMatch, toastCaptainError],
  );

  const registerApplyUndo = useCallback(
    (changes: BudgetRuleApplyChange[]) => {
      if (changes.length === 0) return;
      const label =
        changes.length === 1
          ? autopilotCopy.toast.undoApplyLabel
          : autopilotCopy.toast.undoApplyLabelCount(changes.length);
      pushUndo({
        id: crypto.randomUUID(),
        label,
        payload: changes,
        undo: async () => {
          await restoreBudgetRuleApplyChanges(changes);
          await refresh();
        },
        redo: async () => {
          await reapplyBudgetRuleApplyChanges(changes);
          await refresh();
        },
      });
    },
    [autopilotCopy.toast, pushUndo, refresh],
  );

  useEffect(() => {
    if (!deepLinkRuleId || deepLinkOpenedRef.current === deepLinkRuleId) return;
    const rule = rules.find((row) => row.id === deepLinkRuleId);
    if (!rule) return;
    deepLinkOpenedRef.current = deepLinkRuleId;

    const timer = window.setTimeout(() => {
      setListFilter(BUDGET_RULES_LIST_DEFAULT_FILTER);
      setListSort("category");

      window.setTimeout(() => {
        const el = document.getElementById(`budget-rule-${rule.id}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        if (deepLinkFocus) {
          setHighlightRuleId(rule.id);
          window.setTimeout(() => {
            setHighlightRuleId((current) =>
              current === rule.id ? null : current,
            );
          }, 2800);
        }

        if (deepLinkEdit) {
          setEditRule(rule);
          setFormInstanceId((id) => id + 1);
          setFormOpen(true);
          return;
        }

        if (!deepLinkFocus) return;

        void (async () => {
          const ok = await loadPreview(rule);
          if (!ok) deepLinkOpenedRef.current = null;
        })();
      }, 50);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [deepLinkEdit, deepLinkFocus, deepLinkRuleId, loadPreview, rules]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (!budgetRulesListHasActiveFilters(activeListFilter)) return;
      setListFilter(BUDGET_RULES_LIST_DEFAULT_FILTER);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeListFilter]);

  async function handleDelete(id: string) {
    await withBusyKey(setDeletingId, id, async () => {
      try {
        await deleteBudgetRuleClient(id);
        setRules((current) => current.filter((rule) => rule.id !== id));
        if (previewRuleId === id) {
          setPreviewRuleId(null);
          setPreviewMatches([]);
          setPreviewTotalMatched(null);
          closePreviewMatchSheet();
        }
        void refresh();
        toast.success(copy.rulesToastRemoved);
      } catch (err) {
        toastCaptainError(autopilotCopy.toast.deleteFailed, err);
      }
    });
  }

  async function handleDeleteUnused(rule: BudgetRuleRow, undoLabel: string) {
    const snapshot = unusedRuleSnapshot(rule);
    await withBusyKey(setDeletingId, rule.id, async () => {
      try {
        await deleteBudgetRuleClient(rule.id);
        setRules((current) => current.filter((row) => row.id !== rule.id));
        if (previewRuleId === rule.id) {
          setPreviewRuleId(null);
          setPreviewMatches([]);
          setPreviewTotalMatched(null);
          closePreviewMatchSheet();
        }
        void refresh();
        const restoredId = { current: rule.id };
        pushUndo({
          id: crypto.randomUUID(),
          label: undoLabel,
          payload: snapshot,
          undo: async () => {
            const restored = await restoreUnusedBudgetRuleClient(snapshot);
            restoredId.current = restored.id;
            await refresh();
          },
          redo: async () => {
            await deleteBudgetRuleClient(restoredId.current);
            await refresh();
          },
        });
      } catch (err) {
        toastCaptainError(autopilotCopy.toast.deleteFailed, err);
      }
    });
  }

  function openRemoveExactDuplicate(ruleId: string) {
    const groups = groupExactDuplicateBudgetRules(rules);
    const group = groups.find((rows) => rows.some((row) => row.id === ruleId));
    if (!group) return;
    const resolved = resolveBudgetRuleDuplicateRemoval(group, ruleId);
    if (!resolved) return;
    setConfirmDuplicateRemove(resolved);
  }

  async function handleRemoveExactDuplicate(removeId: string) {
    const removed = rules.find((row) => row.id === removeId);
    if (!removed) return;
    const snapshot = { ...removed };
    await withBusyKey(setDeletingId, removeId, async () => {
      try {
        await deleteBudgetRuleClient(removeId);
        setRules((current) => current.filter((rule) => rule.id !== removeId));
        if (previewRuleId === removeId) {
          setPreviewRuleId(null);
          setPreviewMatches([]);
          setPreviewTotalMatched(null);
          closePreviewMatchSheet();
        }
        void refresh();
        const restoredId = { current: null as string | null };
        pushUndo({
          id: crypto.randomUUID(),
          label: autopilotCopy.duplicateRemove,
          payload: snapshot,
          undo: async () => {
            const created = await createBudgetRuleClient({
              payeeContains: snapshot.payeeContains,
              category: snapshot.category,
              flow: snapshot.flow,
              amountMin: snapshot.amountMin,
              amountMax: snapshot.amountMax,
              displayPayee: snapshot.displayPayee ?? null,
              destinationAccountId: snapshot.destinationAccountId ?? null,
              linkedContractId: snapshot.linkedContractId ?? null,
              priority: snapshot.priority,
            });
            restoredId.current = created.row.id;
            await refresh();
          },
          redo: async () => {
            const id = restoredId.current;
            if (!id) return;
            await deleteBudgetRuleClient(id);
            restoredId.current = null;
            await refresh();
          },
        });
      } catch (err) {
        toastCaptainError(autopilotCopy.toast.deleteFailed, err);
      }
    });
  }

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const sortableIds = useMemo(
    () => visibleRules.map((rule) => rule.id),
    [visibleRules],
  );

  const reorderPendingRef = useRef(false);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);

  const applyLocalOrder = useCallback((orderedIds: string[]) => {
    const priorityMap = prioritiesForReorder(orderedIds);
    setRules((current) =>
      sortBudgetRulesByPriority(
        current.map((rule) => ({
          ...rule,
          priority: priorityMap.get(rule.id) ?? rule.priority,
        })),
      ),
    );
  }, []);

  const persistOrder = useCallback(
    async (orderedIds: string[]) => {
      if (orderedIds.length !== rules.length) {
        reorderPendingRef.current = false;
        toastCaptainError(
          autopilotCopy.toast.reorderFailed,
          new Error(autopilotCopy.toast.reorderFailed),
        );
        return;
      }
      reorderPendingRef.current = true;
      try {
        await withBusy(setReordering, async () => {
          try {
            const rows = await reorderBudgetRulesClient(orderedIds);
            setRules(sortBudgetRulesByPriority(rows));
            void refresh();
            toast.success(copy.rulesToastPriority);
          } catch (err) {
            toastCaptainError(autopilotCopy.toast.reorderFailed, err);
            try {
              const nextRules = await fetchBudgetRules();
              setRules(sortBudgetRulesByPriority(nextRules));
            } catch {
              // refresh already failed above
            }
          }
        });
      } finally {
        reorderPendingRef.current = false;
      }
    },
    [
      autopilotCopy.toast.reorderFailed,
      copy.rulesToastPriority,
      refresh,
      rules.length,
      toastCaptainError,
    ],
  );

  /** Rank `ruleId` directly above the rule that wins its bookings. */
  function moveRuleAbove(ruleId: string, aboveId: string) {
    if (reordering || reorderPendingRef.current) return;
    const nextIds = budgetRuleOrderAbove(rules, ruleId, aboveId);
    if (!nextIds) return;
    reorderPendingRef.current = true;
    applyLocalOrder(nextIds);
    void persistOrder(nextIds);
  }

  function handleDragStart() {
    if (previewRuleId != null) {
      setPreviewRuleId(null);
      setPreviewMatches([]);
      setPreviewTotalMatched(null);
      closePreviewMatchSheet();
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveDragId(null);
    if (!reorderEnabled || reordering || reorderPendingRef.current) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    if (sortableIds.length !== rules.length) return;

    const oldIndex = sortableIds.indexOf(String(active.id));
    const newIndex = sortableIds.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;

    const nextIds = arrayMove(sortableIds, oldIndex, newIndex);
    reorderPendingRef.current = true;
    applyLocalOrder(nextIds);
    void persistOrder(nextIds);
  }

  function handleDragCancel() {
    setActiveDragId(null);
  }

  function closePreviewMatchSheet() {
    openMatchGenRef.current += 1;
    setPreviewMatchOpen(false);
    setPreviewMatchRow(null);
    setOpeningMatchId(null);
  }

  function handlePreviewMatchOpenChange(open: boolean) {
    setPreviewMatchOpen(open);
    if (!open) closePreviewMatchSheet();
  }

  async function handleOpenPreviewMatch(match: BudgetRuleTestTransaction) {
    const gen = ++openMatchGenRef.current;
    await withBusyKey(setOpeningMatchId, match.id, async () => {
      try {
        const row = await fetchBudgetTransaction(match.id);
        if (openMatchGenRef.current !== gen) return;
        setPreviewMatchRow(row);
        setPreviewMatchOpen(true);
      } catch (err) {
        if (openMatchGenRef.current !== gen) return;
        toastCaptainError(autopilotCopy.toast.previewOpenFailed, err);
      }
    });
  }

  async function handlePreviewMatchSaved(row: BudgetTransactionRow) {
    setPreviewMatchRow(row);
    const previewId = previewRuleIdRef.current;
    if (!previewId) return;
    const rule = rules.find((item) => item.id === previewId);
    if (rule) await loadPreview(rule);
  }

  async function handleTest(rule: BudgetRuleRow) {
    if (previewRuleId === rule.id) {
      setPreviewRuleId(null);
      setPreviewMatches([]);
      setPreviewTotalMatched(null);
      closePreviewMatchSheet();
      return;
    }
    await loadPreview(rule, { announceEmpty: true });
  }

  function appliedToast(updated: number) {
    if (updated === 0) {
      toast.success(autopilotCopy.toast.appliedNone);
    } else if (updated === 1) {
      toast.success(autopilotCopy.toast.appliedOne);
    } else {
      toast.success(autopilotCopy.toast.appliedMany(updated));
    }
  }

  async function handleApplySelected(
    rule: BudgetRuleRow,
    transactionIds: string[],
  ) {
    if (transactionIds.length === 0) return;
    await withBusyKey(setApplyingId, rule.id, async () => {
      try {
        const result = await applyBudgetRuleToPastClient(rule.id, {
          transactionIds,
        });
        await refresh();
        registerApplyUndo(result.changes);
        if (result.changes.length === 0) {
          appliedToast(result.updated);
        }
        // The rule's panel stays open with its bookings re-read, so the
        // captain sees what moved and what is left.
        if (previewRuleIdRef.current === rule.id) await loadPreview(rule);
      } catch (err) {
        toastCaptainError(autopilotCopy.toast.applyFailed, err);
      }
    });
  }

  async function handleApplyAllMatching(rule: BudgetRuleRow) {
    await withBusyKey(setApplyingId, rule.id, async () => {
      try {
        const result = await applyBudgetRuleToPastClient(rule.id);
        await refresh();
        registerApplyUndo(result.changes);
        if (result.changes.length === 0) {
          appliedToast(result.updated);
        }
        // The rule's panel stays open with its bookings re-read, so the
        // captain sees what moved and what is left.
        if (previewRuleIdRef.current === rule.id) await loadPreview(rule);
      } catch (err) {
        toastCaptainError(autopilotCopy.toast.applyFailed, err);
      }
    });
  }

  function openCreate() {
    closePreviewMatchSheet();
    setEditRule(null);
    setFormInstanceId((id) => id + 1);
    setFormOpen(true);
  }

  function openEdit(rule: BudgetRuleRow) {
    closePreviewMatchSheet();
    setEditRule(rule);
    setFormInstanceId((id) => id + 1);
    setFormOpen(true);
  }

  function handleFormOpenChange(open: boolean) {
    setFormOpen(open);
    if (!open) setEditRule(null);
  }

  async function handleRuleSaved(
    row: BudgetRuleRow,
    meta?: { changes: BudgetRuleApplyChange[] },
  ) {
    setRules((current) => {
      const without = current.filter((item) => item.id !== row.id);
      return sortBudgetRulesByPriority([row, ...without]);
    });
    if (meta && meta.changes.length > 0) {
      registerApplyUndo(meta.changes);
    }
    const previewId = previewRuleId;
    const nextRules = await refresh();
    if (previewRuleIdRef.current !== previewId) return;
    const historyRule = budgetRuleHistoryToReload({
      previewRuleId: previewId,
      saved: row,
      rules: nextRules ?? [],
    });
    if (historyRule) {
      await loadPreview(historyRule);
    }
  }

  function openBulkApply(ruleIds?: string[]) {
    if (ruleIds != null) {
      setApplySheetRuleIds(ruleIds);
    } else if (hasActiveFilters || listFilter.flow !== "all") {
      setApplySheetRuleIds(visibleRules.map((rule) => rule.id));
    } else {
      setApplySheetRuleIds(null);
    }
    setApplySheetOpen(true);
  }

  // Sort is its own menu, so clearing filters keeps it.
  function clearFilters() {
    setListFilter(BUDGET_RULES_LIST_DEFAULT_FILTER);
  }

  return {
    copy,
    budgetCopy,
    autopilotCopy,
    listCopy,
    confirmDelete,
    setConfirmDelete,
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
    previewMatchPeriod: parseBudgetPeriodFromIsoDate(
      previewMatchRow?.date ?? "",
    ) ?? {
      year: analytics.year,
      month: analytics.month,
    },
    openingMatchId,
    handleOpenPreviewMatch,
    handlePreviewMatchOpenChange,
    handlePreviewMatchSaved,
    applyingId,
    listFilter,
    setListFilter,
    searchComposition: rulesSearch.compositionProps,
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
    searchActive,
    refresh,
    registerApplyUndo,
    handleDelete,
    handleDeleteUnused,
    sensors,
    sortableIds,
    activeDragId,
    setActiveDragId,
    handleDragStart,
    handleDragEnd,
    handleDragCancel,
    handleTest,
    moveRuleAbove,
    handleApplySelected,
    handleApplyAllMatching,
    openCreate,
    openEdit,
    openBulkApply,
    clearFilters,
  };
}
