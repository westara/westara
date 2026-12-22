"use client";

import { Plus, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import {
  ProfileSettingsGroup,
  ProfileSettingsRow,
} from "@/components/captain/profile-section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useBudgetCustomCategories } from "@/hooks/use-budget-custom-categories";
import { useProfileCopy } from "@/hooks/use-profile-copy";
import {
  BUDGET_ENTRY_KINDS,
  BUDGET_FLOWS,
  BUDGET_RECURRENCES,
  type BudgetEntryKind,
  type BudgetFlow,
  type BudgetRecurrence,
  usesRecurrenceSchedule,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  BUDGET_CUSTOM_CATEGORIES_MAX,
  type BudgetCustomCategory,
  budgetCustomCategoriesEqual,
  customCategoryKey,
  isBuiltInBudgetCategory,
  normalizeBudgetCustomCategoryLabel,
  planBudgetCustomCategoryUpdate,
} from "@/lib/captain/budget/budget-custom-categories-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

function kindMetaLabel(
  row: BudgetCustomCategory,
  entryKindLabel: (kind: BudgetEntryKind, flow?: BudgetFlow) => string,
  recurrenceLabel: (recurrence: BudgetRecurrence) => string,
): string {
  const kind = entryKindLabel(row.defaultKind, row.flow);
  if (row.defaultKind === "fixed") {
    return `${kind} · ${recurrenceLabel(row.defaultRecurrence)}`;
  }
  return kind;
}

function draftCategoryFromFields(
  label: string,
  flow: BudgetFlow,
  kind: BudgetEntryKind,
  recurrence: BudgetRecurrence,
): BudgetCustomCategory {
  return {
    label: normalizeBudgetCustomCategoryLabel(label),
    flow,
    defaultKind: kind,
    defaultRecurrence: usesRecurrenceSchedule(kind) ? recurrence : "monthly",
  };
}

const ADD_FLOW: BudgetFlow = "expense";
const ADD_KIND: BudgetEntryKind = "variable";
const ADD_RECURRENCE: BudgetRecurrence = "monthly";

function BudgetCustomCategoryDraftForm({
  idPrefix,
  panelId,
  showPlus,
  draftLabel,
  draftFlow,
  draftKind,
  draftRecurrence,
  disabled,
  submitLabel,
  canSubmit,
  onDraftLabel,
  onDraftFlow,
  onDraftKind,
  onDraftRecurrence,
  onSubmit,
  onCancel,
}: {
  idPrefix: string;
  panelId: string;
  showPlus: boolean;
  draftLabel: string;
  draftFlow: BudgetFlow;
  draftKind: BudgetEntryKind;
  draftRecurrence: BudgetRecurrence;
  disabled: boolean;
  submitLabel: string;
  canSubmit: boolean;
  onDraftLabel: (value: string) => void;
  onDraftFlow: (flow: BudgetFlow) => void;
  onDraftKind: (kind: BudgetEntryKind) => void;
  onDraftRecurrence: (recurrence: BudgetRecurrence) => void;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const copy = useProfileCopy();
  const budgetCopy = useBudgetCopy();
  const labelId = `${idPrefix}-label`;
  const flowId = `${idPrefix}-flow`;
  const kindId = `${idPrefix}-kind`;
  const recurrenceId = `${idPrefix}-recurrence`;

  return (
    <div
      id={panelId}
      className="captain-whisper-enter divide-y divide-border/45 border-t border-border/45"
    >
      <ProfileSettingsRow
        label={copy.defaultCategories.addLabel}
        htmlFor={labelId}
      >
        <Input
          id={labelId}
          value={draftLabel}
          onChange={(e) => onDraftLabel(e.target.value)}
          placeholder={copy.defaultCategories.placeholder}
          className="captain-input h-10 w-full sm:w-[14rem]"
          disabled={disabled}
          autoFocus
          autoComplete="off"
          onKeyDown={(e) => {
            if (e.key === "Enter") onSubmit();
          }}
        />
      </ProfileSettingsRow>

      <ProfileSettingsRow
        label={copy.defaultCategories.flowLabel}
        htmlFor={flowId}
      >
        <select
          id={flowId}
          className="captain-input captain-focus-ring h-10 w-full rounded-md border border-input px-3 text-sm sm:w-[12rem]"
          value={draftFlow}
          disabled={disabled}
          onChange={(e) => {
            const flow = e.target.value as BudgetFlow;
            onDraftFlow(flow);
            if (flow === "income" && draftKind === "variable") {
              onDraftKind("fixed");
            }
          }}
        >
          {BUDGET_FLOWS.map((flow) => (
            <option key={flow} value={flow}>
              {budgetCopy.flowLabel(flow)}
            </option>
          ))}
        </select>
      </ProfileSettingsRow>

      <ProfileSettingsRow
        label={copy.defaultCategories.kindLabel}
        htmlFor={kindId}
      >
        <select
          id={kindId}
          className="captain-input captain-focus-ring h-10 w-full rounded-md border border-input px-3 text-sm sm:w-[12rem]"
          value={draftKind}
          disabled={disabled}
          onChange={(e) => {
            const kind = e.target.value as BudgetEntryKind;
            onDraftKind(kind);
            if (!usesRecurrenceSchedule(kind)) {
              onDraftRecurrence("monthly");
            }
          }}
        >
          {BUDGET_ENTRY_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {budgetCopy.entryKindLabel(kind, draftFlow)}
            </option>
          ))}
        </select>
      </ProfileSettingsRow>

      {usesRecurrenceSchedule(draftKind) ? (
        <ProfileSettingsRow
          label={copy.defaultCategories.recurrenceLabel}
          htmlFor={recurrenceId}
        >
          <select
            id={recurrenceId}
            className="captain-input captain-focus-ring h-10 w-full rounded-md border border-input px-3 text-sm sm:w-[12rem]"
            value={draftRecurrence}
            disabled={disabled}
            onChange={(e) =>
              onDraftRecurrence(e.target.value as BudgetRecurrence)
            }
          >
            {BUDGET_RECURRENCES.map((recurrence) => (
              <option key={recurrence} value={recurrence}>
                {budgetCopy.recurrenceLabel(recurrence)}
              </option>
            ))}
          </select>
        </ProfileSettingsRow>
      ) : null}

      <div className="flex justify-end gap-2 px-4 py-3">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="captain-button-outline captain-touch h-9"
          disabled={disabled}
          onClick={onCancel}
        >
          {copy.common.cancel}
        </Button>
        <Button
          variant="gold"
          type="button"
          size="sm"
          className="captain-button-gold captain-touch h-9 gap-1.5"
          disabled={disabled || !canSubmit}
          data-testid="household-category-save"
          onClick={onSubmit}
        >
          {showPlus ? <Plus className="size-3.5" aria-hidden /> : null}
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}

export function BudgetDefaultCategoriesEditor() {
  const copy = useProfileCopy();
  const budgetCopy = useBudgetCopy();
  const {
    categories,
    isLoading,
    isSaving,
    upsertCategory,
    updateCategory,
    removeCategory,
  } = useBudgetCustomCategories();

  const [addOpen, setAddOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] =
    useState<BudgetCustomCategory | null>(null);
  const [draftLabel, setDraftLabel] = useState("");
  const [draftFlow, setDraftFlow] = useState<BudgetFlow>(ADD_FLOW);
  const [draftKind, setDraftKind] = useState<BudgetEntryKind>(ADD_KIND);
  const [draftRecurrence, setDraftRecurrence] =
    useState<BudgetRecurrence>(ADD_RECURRENCE);

  const editingRow =
    categories.find((row) => customCategoryKey(row) === editingKey) ?? null;

  const draft = draftCategoryFromFields(
    draftLabel,
    draftFlow,
    draftKind,
    draftRecurrence,
  );
  const editDirty = editingRow
    ? !budgetCustomCategoriesEqual(editingRow, draft)
    : false;

  function resetAddDraft() {
    setDraftLabel("");
    setDraftFlow(ADD_FLOW);
    setDraftKind(ADD_KIND);
    setDraftRecurrence(ADD_RECURRENCE);
  }

  function openAdd() {
    setEditingKey(null);
    setAddOpen((open) => {
      const next = !open;
      if (next) resetAddDraft();
      return next;
    });
  }

  function openEdit(row: BudgetCustomCategory) {
    const key = customCategoryKey(row);
    setAddOpen(false);
    if (editingKey === key) {
      setEditingKey(null);
      return;
    }
    setEditingKey(key);
    setDraftLabel(row.label);
    setDraftFlow(row.flow);
    setDraftKind(row.defaultKind);
    setDraftRecurrence(row.defaultRecurrence);
  }

  function closeEditor() {
    setAddOpen(false);
    setEditingKey(null);
    resetAddDraft();
  }

  async function saveCategory() {
    if (!draft.label) return;

    if (isBuiltInBudgetCategory(draft.label, draft.flow)) {
      toast.message(copy.defaultCategories.alreadyBuiltIn);
      return;
    }

    if (editingRow) {
      if (!editDirty) {
        setEditingKey(null);
        return;
      }
      const plan = planBudgetCustomCategoryUpdate(
        categories,
        editingRow,
        draft,
      );
      if (!plan.ok) {
        toast.message(
          plan.reason === "duplicate"
            ? copy.defaultCategories.alreadyAdded
            : copy.defaultCategories.saveFailed,
        );
        return;
      }
      try {
        await updateCategory(editingRow, draft);
        setEditingKey(null);
        toast.success(copy.defaultCategories.updated);
      } catch (err) {
        const duplicate =
          err instanceof Error &&
          (err.message === "duplicate" ||
            err.message === "Category already added");
        if (duplicate) {
          toast.message(copy.defaultCategories.alreadyAdded);
          return;
        }
        toast.error(
          err instanceof Error
            ? err.message
            : copy.defaultCategories.saveFailed,
        );
      }
      return;
    }

    if (
      categories.some(
        (row) => customCategoryKey(row) === customCategoryKey(draft),
      )
    ) {
      toast.message(copy.defaultCategories.alreadyAdded);
      return;
    }

    if (categories.length >= BUDGET_CUSTOM_CATEGORIES_MAX) {
      toast.message(copy.defaultCategories.limitReached);
      return;
    }

    try {
      await upsertCategory(draft);
      resetAddDraft();
      setAddOpen(false);
      toast.success(copy.defaultCategories.added);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : copy.defaultCategories.saveFailed,
      );
    }
  }

  async function confirmRemove() {
    if (!pendingRemove) return;
    try {
      await removeCategory(pendingRemove);
      if (editingKey === customCategoryKey(pendingRemove)) {
        setEditingKey(null);
      }
      setPendingRemove(null);
      toast.success(copy.defaultCategories.removed);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : copy.defaultCategories.saveFailed,
      );
    }
  }

  const draftForm = (
    idPrefix: string,
    panelId: string,
    submitLabel: string,
    canSubmit: boolean,
    showPlus: boolean,
  ) => (
    <BudgetCustomCategoryDraftForm
      idPrefix={idPrefix}
      panelId={panelId}
      showPlus={showPlus}
      draftLabel={draftLabel}
      draftFlow={draftFlow}
      draftKind={draftKind}
      draftRecurrence={draftRecurrence}
      disabled={isLoading || isSaving}
      submitLabel={submitLabel}
      canSubmit={canSubmit}
      onDraftLabel={setDraftLabel}
      onDraftFlow={setDraftFlow}
      onDraftKind={setDraftKind}
      onDraftRecurrence={setDraftRecurrence}
      onSubmit={() => void saveCategory()}
      onCancel={closeEditor}
    />
  );

  return (
    <ProfileSettingsGroup
      id="household-categories"
      title={copy.defaultCategories.title}
      hint={copy.defaultCategories.description}
      hintAria={copy.defaultCategories.descriptionAria}
    >
      {isLoading ? (
        <div className="px-4 py-3.5 captain-type-meta text-muted-foreground">
          {copy.defaultCategories.loading}
        </div>
      ) : categories.length > 0 ? (
        categories.map((row) => {
          const key = customCategoryKey(row);
          const editing = editingKey === key;
          return (
            <div key={key}>
              <div className="profile-settings-row flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[0.9375rem] font-medium leading-snug text-card-foreground sm:text-sm">
                    {row.label}
                  </p>
                  <p className="captain-type-meta text-muted-foreground">
                    {budgetCopy.flowLabel(row.flow)} ·{" "}
                    {kindMetaLabel(
                      row,
                      budgetCopy.entryKindLabel,
                      budgetCopy.recurrenceLabel,
                    )}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-4">
                  <button
                    type="button"
                    onClick={() => openEdit(row)}
                    aria-expanded={editing}
                    aria-controls={
                      editing ? "household-category-edit-panel" : undefined
                    }
                    data-testid="household-change-category"
                    aria-label={
                      editing
                        ? copy.defaultCategories.collapseAdd
                        : copy.defaultCategories.editAria(row.label)
                    }
                    className="profile-settings-link captain-touch captain-focus-ring captain-type-meta rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
                    disabled={isSaving}
                  >
                    {editing
                      ? copy.defaultCategories.collapseAdd
                      : copy.defaultCategories.edit}
                  </button>
                  <button
                    type="button"
                    className="captain-touch captain-focus-ring shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
                    disabled={isSaving}
                    onClick={() => setPendingRemove(row)}
                    aria-label={copy.defaultCategories.removeAria(row.label)}
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </div>
              </div>
              {editing
                ? draftForm(
                    "household-category-edit",
                    "household-category-edit-panel",
                    copy.defaultCategories.save,
                    editDirty && Boolean(draft.label),
                    false,
                  )
                : null}
            </div>
          );
        })
      ) : (
        <div className="px-4 py-3.5 captain-type-meta text-muted-foreground">
          {copy.defaultCategories.empty}
        </div>
      )}

      <div className="px-4 py-1">
        <Link
          href="/help?item=household-custom-categories"
          className="profile-settings-link captain-touch captain-focus-ring captain-type-meta inline-flex items-center rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
        >
          {copy.defaultCategories.help}
        </Link>
      </div>

      <ProfileSettingsRow
        label={copy.defaultCategories.add}
        tip={copy.defaultCategories.builtInList}
        tipAria={copy.defaultCategories.builtInList}
      >
        <button
          type="button"
          onClick={openAdd}
          aria-expanded={addOpen}
          aria-controls="household-categories-add"
          className="profile-settings-link captain-touch captain-focus-ring captain-type-meta rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
        >
          {addOpen
            ? copy.defaultCategories.collapseAdd
            : copy.defaultCategories.expandAdd}
        </button>
      </ProfileSettingsRow>

      {addOpen && editingKey == null
        ? draftForm(
            "household-categories-add",
            "household-categories-add",
            copy.defaultCategories.add,
            Boolean(draft.label.trim()),
            true,
          )
        : null}

      <CaptainConfirmDialog
        open={pendingRemove != null}
        onOpenChange={(open) => {
          if (!open) setPendingRemove(null);
        }}
        title={
          pendingRemove
            ? copy.defaultCategories.removeTitle(pendingRemove.label)
            : copy.defaultCategories.removeConfirm
        }
        description={copy.defaultCategories.removeDescription}
        confirmLabel={copy.defaultCategories.removeConfirm}
        cancelLabel={copy.common.cancel}
        variant="destructive"
        loading={isSaving}
        confirmTestId="household-remove-category-confirm"
        onConfirm={() => void confirmRemove()}
      />
    </ProfileSettingsGroup>
  );
}
