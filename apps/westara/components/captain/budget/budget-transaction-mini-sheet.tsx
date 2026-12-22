"use client";

import { ChevronDown, Copy, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { BudgetFlowSwitch } from "@/components/captain/budget/budget-flow-switch";
import { BudgetImmerSoOffer } from "@/components/captain/budget/budget-immer-so-offer";
import {
  BudgetMerkenInline,
  type BudgetMerkenInlineHandle,
} from "@/components/captain/budget/budget-merken-inline";
import {
  BudgetSheet,
  BudgetSheetFooter,
  BudgetSheetFooterSplit,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { BudgetTransactionAccountField } from "@/components/captain/budget/budget-transaction-account-field";
import { BudgetTransactionAmountDateRow } from "@/components/captain/budget/budget-transaction-amount-date-row";
import { BudgetTransactionContractActions } from "@/components/captain/budget/budget-transaction-contract-actions";
import { BudgetTransactionIdentityFacts } from "@/components/captain/budget/budget-transaction-identity-facts";
import { BudgetTransactionMiniSheetPayeeField } from "@/components/captain/budget/budget-transaction-mini-sheet-payee-field";
import {
  buildMiniSheetCreateInput,
  initialMiniSheetState,
  miniSheetKontoMovable,
} from "@/components/captain/budget/budget-transaction-mini-sheet-state";
import { BudgetTransactionNoteFields } from "@/components/captain/budget/budget-transaction-note-fields";
import {
  BudgetTransactionSplitEditor,
  BudgetTransactionSplitParkedWell,
} from "@/components/captain/budget/budget-transaction-split-editor";
import { BudgetTransactionSplitStartActions } from "@/components/captain/budget/budget-transaction-split-start-actions";
import { BudgetWritableCategoryField } from "@/components/captain/budget/budget-writable-category-field";
import { Button } from "@/components/ui/button";
import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useBudgetCustomCategories } from "@/hooks/use-budget-custom-categories";
import { useBudgetImmerSo } from "@/hooks/use-budget-immer-so";
import { useBudgetOutboxEnabled } from "@/hooks/use-budget-outbox";
import { useBudgetPlatformOverrides } from "@/hooks/use-budget-platform-overrides";
import { useBudgetTransactionDuplicate } from "@/hooks/use-budget-transaction-duplicate";
import { useBudgetTransactionSplit } from "@/hooks/use-budget-transaction-split";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useSheetFieldAboveKeyboard } from "@/hooks/use-sheet-field-above-keyboard";
import { useUndoStack } from "@/hooks/use-undo-stack";
import { accountHubAisOwnsCash } from "@/lib/captain/accounts/account-hub-actions-shared";
import { fetchAccountsSettingsClient } from "@/lib/captain/accounts/accounts-client-shared";
import { accountOptionLabel } from "@/lib/captain/accounts/accounts-picker-client-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { bankBookingHeadline } from "@/lib/captain/budget/bank-booking-identity-shared";
import { prepareBudgetBookingEditSave } from "@/lib/captain/budget/budget-booking-edit-shared";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import { BUDGET_ACTUALS_CATEGORY_ICON_STYLE } from "@/lib/captain/budget/budget-category-icons-shared";
import { budgetCategoryOptionsWithCustom } from "@/lib/captain/budget/budget-custom-categories-shared";
import {
  accountsForActualsPicker,
  defaultAccountIdFromOptions,
} from "@/lib/captain/budget/budget-import-label-shared";
import {
  type BudgetMerkenCommitResult,
  redoBudgetMerkenCommit,
  undoBudgetMerkenCommit,
} from "@/lib/captain/budget/budget-merken-commit-client";
import { parseBudgetMoneyInput } from "@/lib/captain/budget/budget-money-input-shared";
import {
  createBudgetTransactionWithOutbox,
  patchBudgetTransactionWithOutbox,
  removeBudgetOutboxCreateByTempId,
  removeBudgetOutboxPatchForId,
} from "@/lib/captain/budget/budget-outbox-client";
import { parseBudgetPeriodFromIsoDate } from "@/lib/captain/budget/budget-period-shared";
import { isBudgetTransactionRollupEntry } from "@/lib/captain/budget/budget-rollup-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { budgetSplitSheetWorkKind } from "@/lib/captain/budget/budget-split-shared";
import {
  canSubmitBudgetTransactionAccount,
  resolveBudgetTransactionAccountForSave,
} from "@/lib/captain/budget/budget-transaction-account-shared";
import {
  createBudgetTransactionClient,
  deleteBudgetTransactionClient,
  patchBudgetTransactionClient,
} from "@/lib/captain/budget/budget-transactions-client-shared";
import {
  type BudgetTransactionRow,
  isBudgetTransactionTempId,
} from "@/lib/captain/budget/budget-transactions-shared";
import { BUDGET_ACTUALS_SPLIT_HELP_HREF } from "@/lib/captain/budget/budget-ui-shared";
import { markActualsContractClient } from "@/lib/captain/contracts/contracts-api-client";
import { flagActualsAsContract } from "@/lib/captain/contracts/contracts-flag-from-actuals-client";
import { CONTRACT_NAV_HREF } from "@/lib/captain/contracts/contracts-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import { captainHapticPulse } from "@/lib/captain/core/haptic-shared";
import { captainCelebrateSave } from "@/lib/captain/core/success-feedback-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { useCaptainContracts } from "@/providers/captain-contracts-provider";

type BudgetTransactionMiniSheetProps = {
  open: boolean;
  mode: "create" | "edit";
  year: number;
  month: number;
  transaction?: BudgetTransactionRow | null;
  defaultFlow?: BudgetFlow;
  /** Prefill host when Actuals is scoped to one account. */
  defaultAccountId?: string | null;
  /** Optional list of current budget entries (for the year) to detect multiple plan lines for a category and show guidance. */
  budgetEntries?: BudgetEntryRow[];
  onOpenChange: (open: boolean) => void;
  onSaved: (
    row: BudgetTransactionRow,
    group?: { legs: readonly BudgetTransactionRow[] },
  ) => void;
  onDeleted?: (id: string) => void;
  /** Called for explicit delete from edit mode (parent handles undo/outbox/toast) */
  onDelete?: (transaction: BudgetTransactionRow) => void;
  /** Refresh Actuals after Merken rewrites other bookings in the window. */
  onActualsChanged?: () => void;
};

function BudgetTransactionMiniSheetBody({
  mode,
  year,
  month,
  transaction,
  defaultFlow = "expense",
  defaultAccountId = null,
  budgetEntries = [],
  onOpenChange,
  onSaved,
  onDeleted,
  onDelete,
  onActualsChanged,
}: Omit<BudgetTransactionMiniSheetProps, "open">) {
  const budgetCopy = useBudgetCopy();
  const autopilotCopy = useBudgetAutopilotCopy();
  const contractsCopy = useTranslations("pages.budgetContracts");
  const { contractsEnabled } = useCaptainContracts();
  const { money, flowActual } = useFormatBaseMoney();
  const person = useSearchParams().get("person");
  const immerSo = useBudgetImmerSo(person);
  const router = useRouter();
  const [linkedOverride, setLinkedOverride] = useState<
    string | null | undefined
  >(undefined);
  const linkedContractId =
    linkedOverride === undefined
      ? (transaction?.contractId ?? null)
      : linkedOverride;
  const { toastCaptainError } = useCaptainErrorToast();
  const { categories: customCategories, persistNewCategories } =
    useBudgetCustomCategories();
  const { overrides: platformOverrides } = useBudgetPlatformOverrides();
  const mini = budgetCopy.miniSheet;
  const pooledCategoryNote =
    mini.pooledCategoryNote || budgetCopy.form.pooledCategoryNote;
  const outboxEnabled = useBudgetOutboxEnabled();
  const formatLocale = useFormatLocale();
  const { push } = useUndoStack();
  const formId = useId();
  const merkenRef = useRef<BudgetMerkenInlineHandle>(null);
  const initial = initialMiniSheetState(
    mode,
    year,
    month,
    transaction,
    defaultFlow,
    defaultAccountId,
  );
  const [flow, setFlow] = useState(initial.flow);
  const [payee, setPayee] = useState(initial.payee);
  const [bankMemo] = useState(initial.bankMemo);
  const [amount, setAmount] = useState(initial.amount);
  const [category, setCategory] = useState(initial.category);
  const [date, setDate] = useState(initial.date);
  const [noteDraft, setNoteDraft] = useState(initial.note);
  const [accountId, setAccountId] = useState(initial.accountId);
  const [cashAccounts, setCashAccounts] = useState<AccountSettingsRow[]>([]);
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const { duplicating, startDuplicate } = useBudgetTransactionDuplicate(
    formId,
    setDate,
  );
  const isCreate = mode === "create" || duplicating;
  const fieldAboveKeyboard = useSheetFieldAboveKeyboard();
  const split = useBudgetTransactionSplit({
    mode,
    transaction,
    identityCategory: initial.category,
    person,
    onSaved,
    onOpenChange,
    onSuggestCategory: setCategory,
  });
  const {
    alreadySplit,
    canStartSplit,
    splitMode,
    splitParts,
    remainderCategory,
    remainderEuros,
    splitPreview,
    splitTransferBlocked,
    allowTransferRemainder,
    fieldsFrozen,
    savingSplit,
    splitHydrated,
    setSplitParts,
    setRemainderCategory,
    enterSplitMode,
    leaveSplitMode,
    handleAddPart,
    handleEqualSplit,
    handleUnsplit,
    matchReceiptFile,
    saveSplit,
  } = split;
  const splitWorkKind = budgetSplitSheetWorkKind({
    alreadySplit,
    splitMode,
    splitHydrated,
  });
  const draftingSplit =
    mode === "edit" && splitWorkKind === "split-editor" && !alreadySplit;

  const formLabelClass =
    "budget-form-label text-xs font-medium tracking-normal normal-case";

  const periodLabel = budgetCopy.forecastCell.periodLabel(year, month);
  const sheetSubtitle =
    mode === "edit"
      ? `${budgetCopy.flowLabel(flow)} · ${periodLabel}`
      : periodLabel;

  useEffect(() => {
    let cancelled = false;
    void fetchAccountsSettingsClient()
      .then((accounts) => {
        if (cancelled) return;
        const eligible = accountsForActualsPicker(accounts);
        const currentId = initial.accountId.trim();
        const current =
          currentId && !eligible.some((account) => account.id === currentId)
            ? accounts.find((account) => account.id === currentId)
            : undefined;
        const options = current ? [current, ...eligible] : eligible;
        setCashAccounts(options);
        if (!currentId) {
          const suggested = defaultAccountIdFromOptions(options);
          if (suggested) setAccountId(suggested);
        }
        setAccountsLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setCashAccounts([]);
        setAccountsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [initial.accountId]);

  const bookingPeriod = parseBudgetPeriodFromIsoDate(date) ?? { year, month };

  async function commitMerken(
    savedId: string,
    amountValue: number | null,
  ): Promise<BudgetMerkenCommitResult | null> {
    if (isBudgetTransactionTempId(savedId)) return null;
    if (typeof navigator !== "undefined" && !navigator.onLine) return null;
    return (
      (await merkenRef.current?.commit({
        payee,
        bankPayee: transaction?.bankPayee ?? null,
        category,
        flow,
        amount: amountValue,
        periodYear: bookingPeriod.year,
        periodMonth: bookingPeriod.month,
      })) ?? null
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const parsedAmount = parseBudgetMoneyInput(amount);
    if (!fieldsFrozen && (parsedAmount == null || parsedAmount <= 0)) {
      toast.error(mini.toastInvalidAmount);
      return;
    }
    if (!splitMode && !category) {
      toast.error(budgetCopy.toast.pickCategory);
      return;
    }
    if (!fieldsFrozen && !/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
      toast.error(mini.toastInvalidDate);
      return;
    }
    const resolvedAccount = resolveBudgetTransactionAccountForSave({
      mode: isCreate ? "create" : "edit",
      selectedId: accountId,
      // A copy never silently falls back to the original's account.
      existingId: duplicating ? null : transaction?.accountId,
      fallbackId: defaultAccountIdFromOptions(cashAccounts),
    });
    if (resolvedAccount.missingRequired) {
      toast.error(mini.toastAccountRequired);
      return;
    }
    if (resolvedAccount.accountId && resolvedAccount.accountId !== accountId) {
      setAccountId(resolvedAccount.accountId);
    }

    const prepared = prepareBudgetBookingEditSave({
      payee,
      bankMemo,
      importHash: isCreate ? null : transaction?.importHash,
      notes: isCreate ? null : transaction?.notes,
      noteDraft,
    });
    if (prepared.noteOverflow) {
      toast.error(mini.bookingNoteTooLong);
      return;
    }
    const storedPayee = prepared.payee;
    const notePatch = prepared.notePatch;

    await withBusy(setSaving, async () => {
      try {
        if (isCreate) {
          if (parsedAmount == null || parsedAmount <= 0) {
            toast.error(mini.toastInvalidAmount);
            return;
          }
          await persistNewCategories([{ label: category, flow }]);
          const row = await createBudgetTransactionWithOutbox(
            buildMiniSheetCreateInput({
              date,
              payee: storedPayee,
              amount: parsedAmount,
              flow,
              category,
              accountId: resolvedAccount.accountId as string,
              notePatch,
            }),
            { useOutbox: outboxEnabled },
          );
          const merken = await commitMerken(row.id, parsedAmount);
          onSaved(row);
          captainHapticPulse();
          push({
            id: crypto.randomUUID(),
            label: mini.undoCreateLabel(flow, payee || category),
            payload: row,
            undo: async () => {
              if (merken) await undoBudgetMerkenCommit(merken);
              if (isBudgetTransactionTempId(row.id)) {
                await removeBudgetOutboxCreateByTempId(row.id);
              } else {
                await deleteBudgetTransactionClient(row.id);
              }
              onDeleted?.(row.id);
            },
            redo: async () => {
              const recreated = await createBudgetTransactionClient({
                date: row.date,
                payee: row.payee,
                amount: row.amount,
                flow: row.flow,
                category: row.category,
                notes: row.notes,
                accountId: row.accountId ?? resolvedAccount.accountId ?? "",
                importNote: row.importNote,
              });
              onSaved(recreated);
              if (merken) await redoBudgetMerkenCommit(merken);
            },
          });
          captainCelebrateSave();
          // Offline queue needs explicit copy; online confirmation is the undo strip.
          if (outboxEnabled && !navigator.onLine) {
            toast.message(mini.toastQueued);
          }
          if (merken && merken.appliedCount > 0) onActualsChanged?.();
          onOpenChange(false);
          return;
        }

        if (!transaction) return;
        const prior = transaction;
        if (
          await saveSplit({
            payee: storedPayee,
            ...notePatch,
          })
        ) {
          return;
        }
        await persistNewCategories([{ label: category, flow }]);
        const patch =
          prior.splitRole === "identity"
            ? {
                payee: storedPayee,
                ...notePatch,
              }
            : {
                date: date.trim(),
                payee: storedPayee,
                amount: parsedAmount as number,
                flow,
                category,
                ...(resolvedAccount.accountId
                  ? { accountId: resolvedAccount.accountId }
                  : {}),
                ...notePatch,
              };
        const row = await patchBudgetTransactionWithOutbox(
          transaction.id,
          patch,
          { useOutbox: outboxEnabled, prior },
        );
        const merken = await commitMerken(row.id, parsedAmount);
        onSaved(row);
        push({
          id: crypto.randomUUID(),
          label: mini.undoEditLabel(
            bankBookingHeadline(prior.payee) || prior.category,
          ),
          payload: { prior, row },
          undo: async () => {
            if (merken) await undoBudgetMerkenCommit(merken);
            const queued = await removeBudgetOutboxPatchForId(prior.id);
            if (queued) {
              onSaved(prior);
              return;
            }
            const restored = await patchBudgetTransactionClient(prior.id, {
              date: prior.date,
              payee: prior.payee,
              amount: prior.amount,
              flow: prior.flow,
              category: prior.category,
              ...(prepared.noteChanged ? { notes: prior.notes } : {}),
              ...(prior.accountId ? { accountId: prior.accountId } : {}),
            });
            onSaved(restored);
          },
          redo: async () => {
            const redone = await patchBudgetTransactionWithOutbox(
              prior.id,
              {
                date: row.date,
                payee: row.payee,
                amount: row.amount,
                flow: row.flow,
                category: row.category,
                ...(prepared.noteChanged ? { notes: row.notes } : {}),
                ...(row.accountId ? { accountId: row.accountId } : {}),
              },
              { useOutbox: outboxEnabled, prior },
            );
            onSaved(redone);
            if (merken) await redoBudgetMerkenCommit(merken);
          },
        });
        // Offline queue needs explicit copy; online confirmation is the undo strip.
        if (outboxEnabled && !navigator.onLine) {
          toast.message(mini.toastQueuedUpdate);
        }
        if (merken && merken.appliedCount > 0) onActualsChanged?.();

        const keepOpen = await immerSo.afterCategorySave({
          transactionId: transaction.id,
          categoryChanged:
            prior.splitRole !== "identity" && prior.category !== category,
          offline: outboxEnabled && !navigator.onLine,
        });
        if (!keepOpen) onOpenChange(false);
      } catch (error) {
        toastCaptainError(budgetCopy.toast.couldNotSave, error);
      }
    });
  }

  const categories = useMemo(
    () =>
      budgetCategoryOptionsWithCustom(
        flow,
        customCategories,
        platformOverrides,
      ),
    [customCategories, flow, platformOverrides],
  );

  function handleFlowChange(nextFlow: BudgetFlow) {
    setFlow(nextFlow);
    const nextCategories = budgetCategoryOptionsWithCustom(
      nextFlow,
      customCategories,
      platformOverrides,
    );
    if (!nextCategories.some((option) => option.value === category)) {
      setCategory(nextCategories[0]?.value ?? category);
    }
  }

  // Show the guidance note only when there are 2+ non-rollup (i.e. actual planned) entries
  // for the category+flow in this period.
  const nonRollupSiblings = useMemo(() => {
    if (!budgetEntries || budgetEntries.length === 0) return [];
    return budgetEntries.filter(
      (e) =>
        e.year === year &&
        e.month === month &&
        e.category === category &&
        e.flow === flow &&
        !isBudgetTransactionRollupEntry(e),
    );
  }, [budgetEntries, year, month, category, flow]);

  const showGuidance = nonRollupSiblings.length > 1;

  const selectedAccount = cashAccounts.find(
    (account) => account.id === accountId,
  );
  const selectedAccountIsConnected = selectedAccount
    ? accountHubAisOwnsCash({
        accountType: selectedAccount.accountType,
        connectionStatus: selectedAccount.connectionStatus,
        hasBankLink: selectedAccount.hasBankLink,
      })
    : false;
  const lockIdentityFields =
    !duplicating && (fieldsFrozen || Boolean(transaction?.importHash?.trim()));
  const movable = miniSheetKontoMovable(mode, duplicating, split, transaction);
  const canDuplicate =
    mode === "edit" && !duplicating && transaction != null && !fieldsFrozen;
  const identityAmount =
    parseBudgetMoneyInput(amount) ?? transaction?.amount ?? 0;

  const merkenButton =
    payee.trim().length >= 2 && category && !fieldsFrozen ? (
      <BudgetMerkenInline
        ref={merkenRef}
        payee={payee}
        bankPayee={transaction?.bankPayee}
        category={category}
        flow={flow}
        amount={parseBudgetMoneyInput(amount)}
        periodYear={bookingPeriod.year}
        periodMonth={bookingPeriod.month}
      />
    ) : null;

  const { payeeField, bankProvenance } = BudgetTransactionMiniSheetPayeeField({
    formId,
    flow,
    payee,
    bankMemo,
    formLabelClass,
    mini,
    storedPayee: transaction?.payee,
    bankPayee: transaction?.bankPayee,
    onPayeeChange: setPayee,
    onFocus: fieldAboveKeyboard.onFocus,
    onBlur: fieldAboveKeyboard.onBlur,
    autoFocus: mode === "create" && !duplicating,
  });

  const showContractActions =
    mode === "edit" &&
    contractsEnabled &&
    transaction != null &&
    !isBudgetTransactionTempId(transaction.id);

  const contractActions =
    showContractActions && transaction ? (
      <BudgetTransactionContractActions
        linkedContractId={linkedContractId}
        openLabel={contractsCopy("open")}
        unmarkLabel={contractsCopy("unmark")}
        markLabel={contractsCopy("mark")}
        onOpen={() => {
          router.push(
            withHouseholdPersonQuery(
              `${CONTRACT_NAV_HREF}?open=${linkedContractId}`,
              person,
            ),
          );
        }}
        onUnmark={() => {
          void markActualsContractClient(transaction.id, true, person).then(
            () => {
              setLinkedOverride(null);
              toast.success(contractsCopy("unmark"));
            },
          );
        }}
        onMark={() => {
          void flagActualsAsContract({
            transactionId: transaction.id,
            payee: transaction.payee,
            person,
            copy: {
              mark: contractsCopy("mark"),
              learnOnEditTitle: contractsCopy("learnOnEditTitle"),
              learnOnEditDescription: contractsCopy("learnOnEditDescription"),
              learnOnEditAction: contractsCopy("learnOnEditAction"),
              learnOnEditDone: contractsCopy("learnOnEditDone"),
            },
          })
            .then((result) => {
              if (result.contractId) setLinkedOverride(result.contractId);
            })
            .catch((error: unknown) => {
              toastCaptainError(budgetCopy.toast.couldNotSave, error);
            });
        }}
      />
    ) : null;

  const categoryField = (
    <BudgetWritableCategoryField
      id={`${formId}-category`}
      fieldClassName="budget-form-field"
      label={mini.categoryLabel}
      labelClassName={formLabelClass}
      ariaLabel={mini.categoryLabel}
      className="budget-form-select captain-touch h-11 w-full"
      category={category}
      onCategoryChange={setCategory}
      options={categories}
      copy={budgetCopy}
      flow={flow}
      iconStyle={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
      hint={isCreate ? budgetCopy.categoryHint(category) : null}
      note={
        showGuidance && pooledCategoryNote ? (
          <p className="budget-form-field__meta">{pooledCategoryNote}</p>
        ) : null
      }
    />
  );

  const amountDateRow = (
    <BudgetTransactionAmountDateRow
      formId={formId}
      formLabelClass={formLabelClass}
      mini={mini}
      currencyCode={budgetCopy.form.amountCurrency}
      currencySymbol={budgetCopy.form.amountCurrencySymbol || "€"}
      amount={amount}
      onAmountChange={setAmount}
      date={date}
      onDateChange={setDate}
      disabled={fieldsFrozen}
    />
  );

  const accountField = (
    <BudgetTransactionAccountField
      formId={formId}
      formLabelClass={formLabelClass}
      mini={mini}
      mode={mode}
      duplicating={duplicating}
      isCreate={isCreate}
      fieldsFrozen={fieldsFrozen}
      accountsLoaded={accountsLoaded}
      cashAccounts={cashAccounts}
      accountId={accountId}
      onAccountIdChange={setAccountId}
      selectedAccountIsConnected={selectedAccountIsConnected}
      imported={movable}
      moveHint={
        movable && accountId !== initial.accountId
          ? mini.accountMoveHint
          : undefined
      }
    />
  );

  return (
    <>
      <BudgetSheetHeader
        title={
          duplicating
            ? mini.duplicateTitle
            : mode === "create"
              ? mini.createTitle
              : mini.editTitle
        }
        subtitle={sheetSubtitle}
      />
      <span className="sr-only" role="status" aria-live="polite">
        {duplicating ? mini.duplicateAnnounce : ""}
      </span>

      <form
        id={formId}
        noValidate
        inert={immerSo.view != null}
        className="budget-sheet-form budget-form-body flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain px-6 py-4 md:px-7 md:py-5"
        onSubmit={handleSubmit}
      >
        {/* What you decide, in order: who, how much and when, where it belongs. */}
        <div className="budget-form-stack space-y-5">
          {mode === "edit" && lockIdentityFields ? (
            <BudgetTransactionIdentityFacts
              amountText={flowActual(identityAmount, flow)}
              magnitude={identityAmount}
              flow={flow}
              dateText={formatDate(date, formatLocale)}
              accountLabel={
                selectedAccount ? accountOptionLabel(selectedAccount) : ""
              }
              accountSlot={movable ? accountField : null}
              connectedAria={
                selectedAccountIsConnected ? mini.connectedAccountHint : null
              }
            />
          ) : null}
          {payeeField}
          {mode === "edit" && lockIdentityFields ? null : (
            <>
              {amountDateRow}
              {accountField}
            </>
          )}

          {mode === "edit" && splitWorkKind === "split-editor" ? (
            <BudgetTransactionSplitEditor
              formId={formId}
              copy={budgetCopy}
              title={mini.splitSection}
              helpHref={BUDGET_ACTUALS_SPLIT_HELP_HREF}
              helpLabel={budgetCopy.spendPage.helpLinkLabel}
              helpAria={mini.splitHelpAria}
              leaveLabel={alreadySplit ? mini.splitUnsplit : mini.splitLeave}
              leaveTestId={
                alreadySplit ? "budget-tx-unsplit" : "budget-tx-split-leave"
              }
              onLeave={() => {
                if (alreadySplit) void handleUnsplit();
                else leaveSplitMode();
              }}
              parts={splitParts}
              setParts={setSplitParts}
              remainderCategory={remainderCategory}
              remainderDisplay={
                remainderEuros == null ? null : money(remainderEuros)
              }
              remainderNegative={remainderEuros == null}
              transferBlocked={splitTransferBlocked}
              cashRemainder={allowTransferRemainder}
              categories={categories}
              onAddPart={handleAddPart}
              onEqualSplit={handleEqualSplit}
              onRemainderCategoryChange={setRemainderCategory}
            />
          ) : mode === "edit" &&
            (splitWorkKind === "split-hydrate" ||
              splitWorkKind === "unsplit-only") ? (
            <BudgetTransactionSplitParkedWell
              hint={mini.splitFrozenHint}
              unsplitLabel={mini.splitUnsplit}
              disabled={savingSplit}
              onUnsplit={handleUnsplit}
            />
          ) : (
            <>
              <div className="budget-form-section">
                {categoryField}
                {canStartSplit && !duplicating ? (
                  <BudgetTransactionSplitStartActions
                    splitLabel={mini.splitAction}
                    receiptLabel={mini.receiptAction}
                    errorFallback={budgetCopy.receiptSheet.couldNotMatch}
                    onEnterSplit={enterSplitMode}
                    onReceiptFile={matchReceiptFile}
                  />
                ) : null}
              </div>
              {/* Type: a small switch for a new booking, the subtitle says it when editing. */}
              {isCreate ? (
                <BudgetFlowSwitch
                  label={autopilotCopy.form.typeLabel}
                  labelClassName={formLabelClass}
                  value={flow}
                  onChange={handleFlowChange}
                />
              ) : null}
              {merkenButton}
            </>
          )}

          <details
            className="budget-form-advanced captain-disclosure group"
            open={showAdvanced}
            onToggle={(e) =>
              setShowAdvanced((e.target as HTMLDetailsElement).open)
            }
          >
            <summary className="captain-touch captain-type-meta flex min-h-11 cursor-pointer list-none items-center gap-1.5 py-2 font-medium text-muted-foreground/80 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35 sm:min-h-10 [&::-webkit-details-marker]:hidden">
              <ChevronDown
                className="size-3.5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                aria-hidden
              />
              <span className="min-w-0 truncate">
                {mini.advanced}
                {!showAdvanced && noteDraft.trim()
                  ? ` · ${noteDraft.trim()}`
                  : null}
              </span>
            </summary>
            <div className="captain-disclosure__panel">
              <div className="budget-form-advanced__body">
                {duplicating ? null : bankProvenance}
                {duplicating ? null : contractActions}
                <BudgetTransactionNoteFields
                  formId={formId}
                  labelClassName={formLabelClass}
                  importLabel={duplicating ? null : transaction?.importNote}
                  storedNotes={
                    mode === "edit" && !duplicating ? transaction?.notes : null
                  }
                  draft={noteDraft}
                  onDraftChange={setNoteDraft}
                  onFocus={fieldAboveKeyboard.onFocus}
                  onBlur={fieldAboveKeyboard.onBlur}
                  copy={mini}
                />
              </div>
            </div>
          </details>
        </div>
      </form>

      {immerSo.view ? (
        <BudgetSheetFooter>
          <BudgetImmerSoOffer
            view={immerSo.view}
            categoryLabel={budgetCopy.categoryLabel(immerSo.view.category)}
            busy={immerSo.busy}
            onRemember={() => {
              void immerSo.remember().catch((error: unknown) => {
                toastCaptainError(budgetCopy.toast.couldNotSave, error);
              });
            }}
            onSuppress={() => {
              immerSo.suppress();
              onOpenChange(false);
            }}
            onYes={() => {
              void immerSo.yes().then((updated) => {
                if (updated > 0) onActualsChanged?.();
                onOpenChange(false);
              });
            }}
            onLater={() => onOpenChange(false)}
          />
        </BudgetSheetFooter>
      ) : (
        <BudgetSheetFooter>
          {canDuplicate ||
          (mode === "edit" && !duplicating && transaction && onDelete) ? (
            <div
              className={`flex w-full items-center gap-3${canDuplicate && onDelete ? " justify-between" : ""}`}
            >
              {canDuplicate ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="captain-touch h-11 justify-start gap-1.5 px-0 text-muted-foreground hover:bg-transparent hover:text-foreground sm:h-9"
                  data-testid="budget-tx-duplicate"
                  aria-label={mini.duplicateAria}
                  onClick={startDuplicate}
                >
                  <Copy className="size-3.5" aria-hidden />
                  {mini.duplicateAction}
                </Button>
              ) : null}
              {mode === "edit" && !duplicating && transaction && onDelete ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="captain-touch h-11 justify-start gap-1.5 px-0 text-[var(--captain-crimson)] hover:bg-transparent hover:text-[var(--captain-crimson)] sm:h-9"
                  data-testid="budget-tx-delete"
                  aria-label={budgetCopy.inbox.deleteRowAria(
                    payee.trim() || budgetCopy.categoryLabel(category),
                  )}
                  onClick={() => {
                    onDelete(transaction);
                    onOpenChange(false);
                  }}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                  {mini.deleteAction}
                </Button>
              ) : null}
            </div>
          ) : null}
          <BudgetSheetFooterSplit
            cancelLabel={
              draftingSplit ? budgetCopy.form.back : budgetCopy.form.cancel
            }
            onCancel={() => {
              if (draftingSplit) {
                leaveSplitMode();
                return;
              }
              onOpenChange(false);
            }}
            submitLabel={isCreate ? mini.save : mini.update}
            saving={saving || savingSplit}
            disabled={
              !canSubmitBudgetTransactionAccount({
                accountsLoaded,
                accountId,
                mode: isCreate ? "create" : "edit",
              }) ||
              Boolean(splitMode && !splitPreview) ||
              Boolean(splitMode && alreadySplit && !splitHydrated)
            }
            formId={formId}
            submitTestId="budget-tx-save"
          />
        </BudgetSheetFooter>
      )}
    </>
  );
}

export function BudgetTransactionMiniSheet({
  open,
  mode,
  year,
  month,
  transaction,
  defaultFlow = "expense",
  defaultAccountId = null,
  budgetEntries,
  onOpenChange,
  onSaved,
  onDeleted,
  onDelete,
  onActualsChanged,
}: BudgetTransactionMiniSheetProps) {
  const formKey = open
    ? `${mode}-${transaction?.id ?? "new"}-${year}-${month}-${defaultAccountId ?? ""}`
    : "closed";

  return (
    <BudgetSheet open={open} onOpenChange={onOpenChange} dismiss="drag">
      {open ? (
        <BudgetTransactionMiniSheetBody
          key={formKey}
          mode={mode}
          year={year}
          month={month}
          transaction={transaction}
          defaultFlow={defaultFlow}
          defaultAccountId={defaultAccountId}
          budgetEntries={budgetEntries}
          onOpenChange={onOpenChange}
          onSaved={onSaved}
          onDeleted={onDeleted}
          onDelete={onDelete}
          onActualsChanged={onActualsChanged}
        />
      ) : null}
    </BudgetSheet>
  );
}
