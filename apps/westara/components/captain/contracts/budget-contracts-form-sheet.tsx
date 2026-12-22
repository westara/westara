"use client";

import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  type FormEvent,
  type ReactNode,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { BudgetMoneyAmountField } from "@/components/captain/budget/budget-money-amount-field";
import {
  BudgetSheet,
  BudgetSheetFooter,
  BudgetSheetFooterSplit,
  BudgetSheetHeader,
  BudgetSheetSecondaryRow,
} from "@/components/captain/budget/budget-sheet-shell";
import { BudgetWritableCategoryField } from "@/components/captain/budget/budget-writable-category-field";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { ContractEvidenceList } from "@/components/captain/contracts/contract-evidence-list";
import { LoanObligationLinks } from "@/components/captain/contracts/loan-obligation-links";
import { moneyCurrencySymbol } from "@/components/captain/money-amount-field";
import { AmountDisplay } from "@/components/ui/amount-display";
import { Button } from "@/components/ui/button";
import { FormattedDate } from "@/components/ui/formatted-amount";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { useBudgetCategoryOptions } from "@/hooks/use-budget-category-options";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useBudgetCustomCategories } from "@/hooks/use-budget-custom-categories";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { fetchAccountsSettingsClient } from "@/lib/captain/accounts/accounts-client-shared";
import { accountOptionLabel } from "@/lib/captain/accounts/accounts-picker-client-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { accountsForActualsPicker } from "@/lib/captain/budget/budget-import-label-shared";
import {
  formatBudgetMoneyInput,
  parseBudgetMoneyInput,
} from "@/lib/captain/budget/budget-money-input-shared";
import { splitContractAmountClient } from "@/lib/captain/contracts/contracts-api-client";
import { contractBookingAmountGroups } from "@/lib/captain/contracts/contracts-evidence-shared";
import {
  accountsForContractLoanPicker,
  CONTRACT_CADENCES,
  CONTRACT_STATUSES,
  type ContractStatus,
  canTransitionContractStatus,
  contractDropsLinkedLoanOnKindChange,
  contractFormKindFields,
  contractPaymentAccountIdForSave,
  contractShowsLinkedLoan,
  contractSplitDisplayName,
  customerNumberPatchValue,
  type HouseholdContractRow,
  newestEvidenceBooking,
  resolveContractKind,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";
import { formatDate, formatMoney } from "@/lib/captain/core/formatters";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";
import type { HouseholdContractPatchInput } from "@/lib/validations/contracts";

const FORM_LABEL =
  "budget-form-label text-xs font-medium tracking-normal normal-case";
const SELECT_CLS = "budget-form-select captain-touch h-11 w-full";
const INPUT_CLS = "budget-form-input captain-touch h-11 w-full py-0 px-3";
const DATE_CLS = "budget-form-input budget-form-date h-11 w-full py-0";

type ContractFormDraft = {
  displayName?: string;
  category?: string;
  lastAmount?: number | null;
  linkedLoanAccountId?: string | null;
};

type FormProps = {
  row: HouseholdContractRow | null;
  draft?: ContractFormDraft | null;
  onCancel: () => void;
  onSaved: (
    input: HouseholdContractPatchInput & { displayName: string },
    options?: { keepOpen?: boolean },
  ) => Promise<HouseholdContractRow | undefined>;
  onDeleted?: () => Promise<void>;
  onSplitAmount?: (created: HouseholdContractRow) => Promise<void>;
};

function statusChoices(current: ContractStatus | null): ContractStatus[] {
  if (!current) return ["active"];
  return CONTRACT_STATUSES.filter(
    (status) =>
      status === current ||
      canTransitionContractStatus(current, status, "captain"),
  );
}

function ContractPaymentAccountMenu({
  id,
  label,
  noneLabel,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  noneLabel: string;
  value: string;
  options: readonly AccountSettingsRow[];
  onChange: (accountId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((account) => account.id === value);
  const closed = selected ? accountOptionLabel(selected) : noneLabel;

  function choose(accountId: string) {
    onChange(accountId);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          SELECT_CLS,
          "inline-flex items-center justify-between gap-2 text-left",
        )}
      >
        <span className="min-w-0 flex-1 truncate font-medium text-foreground">
          {closed}
        </span>
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground/45"
          aria-hidden
        />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="bottom"
        sideOffset={4}
        className="z-[60] max-h-60 w-[var(--anchor-width)] overflow-y-auto overscroll-y-contain p-1"
      >
        <div role="listbox" aria-label={label} className="space-y-0.5">
          <ContractPaymentAccountOption
            selected={!value}
            onSelect={() => choose("")}
          >
            {noneLabel}
          </ContractPaymentAccountOption>
          {options.map((account) => (
            <ContractPaymentAccountOption
              key={account.id}
              selected={value === account.id}
              onSelect={() => choose(account.id)}
            >
              {accountOptionLabel(account)}
            </ContractPaymentAccountOption>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ContractPaymentAccountOption({
  selected,
  onSelect,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      className={cn(
        "flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm font-medium text-foreground transition-colors",
        "hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35",
        selected && "bg-[var(--captain-gold)]/[0.06]",
      )}
      onClick={onSelect}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {selected ? (
        <Check
          className="size-3.5 shrink-0 text-[var(--captain-gold)]"
          aria-hidden
        />
      ) : null}
    </button>
  );
}

function ContractFormField({
  id,
  label,
  hint,
  note,
  children,
}: {
  id?: string;
  label: string;
  hint?: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="budget-form-field min-w-0">
      <Label htmlFor={id} className={FORM_LABEL}>
        {label}
      </Label>
      {children}
      {hint || note ? (
        <div className="grid gap-0.5">
          {hint ? <p className="budget-form-field__meta">{hint}</p> : null}
          {note ? <p className="budget-form-field__meta">{note}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

function BudgetContractsFormFields({
  row,
  draft = null,
  onCancel,
  onSaved,
  onDeleted,
  onSplitAmount,
}: FormProps) {
  const t = useTranslations("pages.budgetContracts");
  const { toastCaptainError } = useCaptainErrorToast();
  const person = useSearchParams().get("person");
  const formId = useId();
  const [displayName, setDisplayName] = useState(
    row?.displayName ?? draft?.displayName ?? "",
  );
  const [cadence, setCadence] = useState<(typeof CONTRACT_CADENCES)[number]>(
    row?.cadence ?? "monthly",
  );
  const [category, setCategory] = useState(
    row?.category ?? draft?.category ?? "",
  );
  const derivedKind = resolveContractKind(category || null, null);
  const [status, setStatus] = useState<ContractStatus>(row?.status ?? "active");
  const [lastAmount, setLastAmount] = useState(
    formatBudgetMoneyInput(row?.lastAmount ?? draft?.lastAmount),
  );
  const [noticeBy, setNoticeBy] = useState(row?.noticeBy ?? "");
  const [startDate, setStartDate] = useState(row?.startDate ?? "");
  const [minimumTermUntil, setMinimumTermUntil] = useState(
    row?.minimumTermUntil ?? "",
  );
  const [noticePeriodDays, setNoticePeriodDays] = useState(
    row?.noticePeriodDays != null ? String(row.noticePeriodDays) : "",
  );
  const [nextRenewal, setNextRenewal] = useState(row?.nextRenewal ?? "");
  const [customerNumber, setCustomerNumber] = useState("");
  const [paymentAccountId, setPaymentAccountId] = useState(
    row?.paymentAccountId ?? "",
  );
  const [linkedLoanAccountId, setLinkedLoanAccountId] = useState(
    row?.linkedLoanAccountId ?? draft?.linkedLoanAccountId ?? "",
  );
  const [notes, setNotes] = useState(row?.notes ?? "");
  const [monthlyEquivalent, setMonthlyEquivalent] = useState(
    formatBudgetMoneyInput(row?.monthlyEquivalent),
  );
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const splitBusy = useRef(false);
  const accountsQuery = useQuery({
    queryKey: ["contracts-payment-accounts", person ?? "all"],
    queryFn: fetchAccountsSettingsClient,
  });
  const accounts = useMemo(
    () => accountsQuery.data ?? [],
    [accountsQuery.data],
  );
  const cashAccounts = useMemo(
    () => accountsForActualsPicker(accounts),
    [accounts],
  );
  const loanAccounts = useMemo(
    () =>
      accountsForContractLoanPicker(
        accounts,
        linkedLoanAccountId || paymentAccountId,
      ),
    [accounts, linkedLoanAccountId, paymentAccountId],
  );
  const cashIdSet = useMemo(
    () => new Set(cashAccounts.map((account) => account.id)),
    [cashAccounts],
  );
  const paymentForSave = contractPaymentAccountIdForSave({
    paymentAccountId,
    accountsLoaded: accountsQuery.isSuccess,
    accounts,
  });
  const paymentChoices = useMemo(() => {
    const rows = [...cashAccounts];
    if (
      !paymentForSave ||
      rows.some((account) => account.id === paymentForSave)
    ) {
      return rows;
    }
    const stored = accounts.find((account) => account.id === paymentForSave);
    if (stored?.accountType === "bank_cash") rows.unshift(stored);
    return rows;
  }, [accounts, cashAccounts, paymentForSave]);
  const resolvedLoanId = linkedLoanAccountId
    ? linkedLoanAccountId
    : cashAccounts.length === 0 || cashIdSet.has(paymentAccountId)
      ? ""
      : loanAccounts.some((account) => account.id === paymentAccountId)
        ? paymentAccountId
        : "";
  const showLinkedLoan = contractShowsLinkedLoan({
    category,
    kind: derivedKind,
    linkedLoanAccountId: resolvedLoanId,
  });
  const statuses = statusChoices(row?.status ?? null);
  const formatLocale = useFormatLocale();
  const newestBooking = useMemo(
    () => newestEvidenceBooking(row?.evidenceBookings ?? []),
    [row?.evidenceBookings],
  );
  const outsideGroups = useMemo(() => {
    if (!row) return [];
    return contractBookingAmountGroups({
      bookings: row.evidenceBookings,
      contractAmount: parseBudgetMoneyInput(lastAmount),
      category: category || null,
      kind: derivedKind,
    }).filter((group) => group.outside);
  }, [category, derivedKind, lastAmount, row]);
  const budgetCopy = useBudgetCopy();
  const { persistNewCategories } = useBudgetCustomCategories();
  const categoryOptions = useBudgetCategoryOptions("expense");
  const contractCategoryOptions = useMemo(() => {
    if (!category || categoryOptions.some((item) => item.value === category)) {
      return categoryOptions;
    }
    return [
      ...categoryOptions,
      {
        value: category,
        defaultKind: null,
        defaultRecurrence: null,
        hint: "",
      },
    ];
  }, [category, categoryOptions]);
  const currencyCode = row?.currency || "EUR";
  const currencySymbol = moneyCurrencySymbol(currencyCode);
  const nameId = `${formId}-name`;
  const cadenceId = `${formId}-cadence`;
  const categoryId = `${formId}-category`;
  const statusId = `${formId}-status`;
  const startId = `${formId}-start`;
  const minTermId = `${formId}-min-term`;
  const noticeDaysId = `${formId}-notice-days`;
  const noticeId = `${formId}-notice`;
  const renewalId = `${formId}-renewal`;
  const customerId = `${formId}-customer`;
  const accountId = `${formId}-account`;
  const notesId = `${formId}-notes`;

  function dropLinkedLoanIfLeaving(nextCategory: string) {
    if (
      !contractDropsLinkedLoanOnKindChange({
        fromCategory: category,
        fromKind: derivedKind,
        toCategory: nextCategory,
        toKind: resolveContractKind(nextCategory || null, null),
      })
    ) {
      return;
    }
    setLinkedLoanAccountId("");
    if (
      paymentAccountId &&
      cashAccounts.length > 0 &&
      !cashIdSet.has(paymentAccountId)
    ) {
      setPaymentAccountId("");
    }
  }

  async function splitOutsideAmount(amount: number) {
    if (splitBusy.current || busy) return;
    splitBusy.current = true;
    setBusy(true);
    if (!row || !onSplitAmount) {
      splitBusy.current = false;
      setBusy(false);
      return;
    }
    try {
      const split = await splitContractAmountClient(
        row.id,
        {
          amount,
          displayName: contractSplitDisplayName(
            displayName || row.displayName,
            amount,
            formatLocale,
          ),
          contractAmount: parseBudgetMoneyInput(lastAmount),
        },
        person,
      );
      if (split.created) toast.success(t("splitAmountDone"));
      await onSplitAmount(split.row);
    } catch (err) {
      toastCaptainError(t("saveError"), err);
    } finally {
      splitBusy.current = false;
      setBusy(false);
    }
  }

  function parseMoneyOrToast(raw: string): number | null | undefined {
    if (!raw.trim()) return null;
    const parsed = parseBudgetMoneyInput(raw);
    if (parsed == null) {
      toast.error(t("invalidAmount"));
      return undefined;
    }
    return parsed;
  }

  function readInput():
    | (HouseholdContractPatchInput & { displayName: string })
    | null {
    if (!displayName.trim()) return null;
    const amount = parseMoneyOrToast(lastAmount);
    if (amount === undefined) return null;
    const equiv = parseMoneyOrToast(monthlyEquivalent);
    if (equiv === undefined) return null;
    const daysRaw = noticePeriodDays.trim();
    const days = daysRaw ? Number.parseInt(daysRaw, 10) : null;
    const customerNumberWrite = customerNumberPatchValue({
      typed: customerNumber,
      hasCustomerNumber: row?.hasCustomerNumber ?? false,
    });
    return {
      displayName: displayName.trim(),
      cadence,
      category: category || null,
      ...contractFormKindFields(derivedKind),
      lastAmount: amount,
      monthlyEquivalent: equiv,
      startDate: startDate || null,
      minimumTermUntil: minimumTermUntil || null,
      noticePeriodDays: Number.isFinite(days) ? days : null,
      noticeBy: noticeBy || null,
      nextRenewal: nextRenewal || null,
      paymentAccountId: paymentForSave || null,
      linkedLoanAccountId: showLinkedLoan ? resolvedLoanId || null : null,
      notes: notes.trim() || null,
      ...(row ? { status } : {}),
      ...(customerNumberWrite !== undefined
        ? { customerNumber: customerNumberWrite }
        : {}),
    };
  }

  async function saveContract(options?: {
    keepOpen?: boolean;
  }): Promise<string | null> {
    if (busy) return null;
    const input = readInput();
    if (!input) return null;
    setBusy(true);
    try {
      if (input.category) {
        await persistNewCategories([
          { label: input.category, flow: "expense" },
        ]);
      }
    } catch (err) {
      toastCaptainError(t("saveError"), err);
      setBusy(false);
      return null;
    }
    try {
      const saved = await onSaved(input, options);
      return saved?.id ?? row?.id ?? null;
    } finally {
      setBusy(false);
    }
  }

  // Every field the sheet can write. Edit saves only once something differs.
  const saveKey = JSON.stringify([
    displayName.trim(),
    cadence,
    category,
    status,
    lastAmount.trim(),
    monthlyEquivalent.trim(),
    noticeBy,
    startDate,
    minimumTermUntil,
    noticePeriodDays.trim(),
    nextRenewal,
    customerNumber.trim(),
    paymentAccountId,
    linkedLoanAccountId,
    notes.trim(),
  ]);
  const [openedSaveKey] = useState(saveKey);
  const nothingToSave = row != null && saveKey === openedSaveKey;

  const parsedAmount = parseBudgetMoneyInput(lastAmount);
  const summaryName = displayName.trim()
    ? visibleContractName(displayName.trim(), t("untitled"))
    : null;
  const summary = summaryName
    ? [
        summaryName,
        parsedAmount != null && parsedAmount > 0
          ? formatMoney(parsedAmount, currencyCode, true, formatLocale)
          : null,
        t(`cadences.${cadence}`),
      ]
        .filter(Boolean)
        .join(" · ")
    : undefined;
  const termsSummary = noticeBy
    ? `${t("noticeBy")} ${formatDate(noticeBy, formatLocale)}`
    : nextRenewal
      ? `${t("nextRenewal")} ${formatDate(nextRenewal, formatLocale)}`
      : null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Enter in a field submits too; an unchanged edit has nothing to send.
    if (nothingToSave) return;
    await saveContract();
  }

  async function handleDelete() {
    if (!onDeleted) return;
    setBusy(true);
    try {
      await onDeleted();
    } finally {
      setBusy(false);
      setDeleteOpen(false);
    }
  }

  return (
    <>
      <BudgetSheetHeader
        title={row ? t("edit") : t("newTitle")}
        subtitle={summary}
      />

      <form
        id={formId}
        autoComplete="off"
        className="budget-sheet-form budget-form-body flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain px-6 py-4 md:px-7 md:py-5"
        onSubmit={handleSubmit}
      >
        {/* What you decide, in order: who, how much, where it belongs, then how it runs. */}
        <div className="budget-form-stack space-y-5">
          <ContractFormField
            id={nameId}
            label={t("nameLabel")}
            hint={t("nameHint")}
          >
            <Input
              id={nameId}
              name="displayName"
              data-testid="contract-name"
              className="budget-form-input h-12 w-full px-3 py-0 text-base"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder={t("namePlaceholder")}
              autoFocus={row == null}
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="next"
            />
          </ContractFormField>

          <div
            className={
              cadence === "irregular" ? "grid gap-3 sm:grid-cols-2" : undefined
            }
          >
            <div className="grid gap-1.5">
              <BudgetMoneyAmountField
                id={`${formId}-amount`}
                name="lastAmount"
                label={t("lastAmount")}
                currencyCode={currencyCode}
                currencySymbol={currencySymbol}
                value={lastAmount}
                onChange={setLastAmount}
                format="money"
              />
              {newestBooking ? (
                <p className="budget-form-field__meta flex flex-wrap items-baseline gap-x-1.5">
                  <span>{t("newestBooking")}</span>
                  <FormattedDate
                    text={formatDate(newestBooking.date, formatLocale)}
                  />
                  <AmountDisplay
                    value={Math.abs(newestBooking.amount)}
                    currency={currencyCode}
                    size="md"
                    signed={false}
                  />
                </p>
              ) : null}
            </div>
            {cadence === "irregular" ? (
              <BudgetMoneyAmountField
                id={`${formId}-equiv`}
                name="monthlyEquivalent"
                label={t("monthlyEquivalent")}
                currencyCode={currencyCode}
                currencySymbol={currencySymbol}
                value={monthlyEquivalent}
                onChange={setMonthlyEquivalent}
                format="money"
              />
            ) : null}
          </div>

          <ContractFormField id={categoryId} label={t("category")}>
            <BudgetWritableCategoryField
              id={categoryId}
              ariaLabel={t("category")}
              className={SELECT_CLS}
              category={category}
              onCategoryChange={(next) => {
                dropLinkedLoanIfLeaving(next);
                setCategory(next);
              }}
              options={contractCategoryOptions}
              copy={budgetCopy}
              flow="expense"
              emptyOption={{ value: "", label: t("categoryNone") }}
            />
          </ContractFormField>

          {showLinkedLoan ? (
            <LoanObligationLinks
              anchor={{
                kind: "contract",
                id: row?.id ?? null,
                name: displayName,
                loanAccountId: resolvedLoanId || null,
                amount: parseBudgetMoneyInput(lastAmount),
              }}
              onLoanAccountIdChange={(id) => {
                setLinkedLoanAccountId(id ?? "");
                if (
                  paymentAccountId &&
                  cashAccounts.length > 0 &&
                  !cashIdSet.has(paymentAccountId)
                ) {
                  setPaymentAccountId("");
                }
              }}
              onPersistContract={() => saveContract({ keepOpen: true })}
            />
          ) : null}

          <div className={row ? "grid gap-3 sm:grid-cols-2" : undefined}>
            <ContractFormField id={cadenceId} label={t("cadence")}>
              <select
                id={cadenceId}
                name="cadence"
                className={SELECT_CLS}
                value={cadence}
                onChange={(event) =>
                  setCadence(
                    event.target.value as (typeof CONTRACT_CADENCES)[number],
                  )
                }
              >
                {CONTRACT_CADENCES.map((item) => (
                  <option key={item} value={item}>
                    {t(`cadences.${item}`)}
                  </option>
                ))}
              </select>
            </ContractFormField>

            {row ? (
              <ContractFormField id={statusId} label={t("status")}>
                <select
                  id={statusId}
                  name="status"
                  className={SELECT_CLS}
                  value={status}
                  onChange={(event) =>
                    setStatus(event.target.value as ContractStatus)
                  }
                >
                  {statuses.map((item) => (
                    <option key={item} value={item}>
                      {t(`statuses.${item}`)}
                    </option>
                  ))}
                </select>
              </ContractFormField>
            ) : null}
          </div>

          <ContractFormField id={accountId} label={t("paymentAccount")}>
            <ContractPaymentAccountMenu
              id={accountId}
              label={t("paymentAccount")}
              noneLabel={t("paymentAccountNone")}
              value={paymentForSave}
              options={paymentChoices}
              onChange={setPaymentAccountId}
            />
          </ContractFormField>

          <details
            className="budget-form-advanced captain-disclosure group"
            open={detailsOpen}
            onToggle={(event) =>
              setDetailsOpen((event.target as HTMLDetailsElement).open)
            }
          >
            <summary className="captain-touch captain-type-meta flex min-h-11 cursor-pointer list-none items-center gap-1.5 py-2 font-medium text-muted-foreground/80 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35 sm:min-h-10 [&::-webkit-details-marker]:hidden">
              <ChevronDown
                className="size-3.5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                aria-hidden
              />
              <span className="min-w-0 truncate">
                {t("details")}
                {!detailsOpen && termsSummary ? ` · ${termsSummary}` : null}
              </span>
            </summary>
            <div className="captain-disclosure__panel">
              <div className="budget-form-advanced__body">
                <div className="grid gap-3 sm:grid-cols-2">
                  <ContractFormField id={startId} label={t("startDate")}>
                    <LocaleDateInput
                      id={startId}
                      value={startDate}
                      onChange={setStartDate}
                      className={DATE_CLS}
                    />
                  </ContractFormField>
                  <ContractFormField
                    id={minTermId}
                    label={t("minimumTermUntil")}
                  >
                    <LocaleDateInput
                      id={minTermId}
                      value={minimumTermUntil}
                      onChange={setMinimumTermUntil}
                      className={DATE_CLS}
                    />
                  </ContractFormField>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <ContractFormField
                    id={noticeDaysId}
                    label={t("noticePeriodDays")}
                  >
                    <Input
                      id={noticeDaysId}
                      name="noticePeriodDays"
                      className={INPUT_CLS}
                      inputMode="numeric"
                      autoComplete="off"
                      value={noticePeriodDays}
                      onChange={(event) =>
                        setNoticePeriodDays(event.target.value)
                      }
                    />
                  </ContractFormField>
                  <ContractFormField id={noticeId} label={t("noticeBy")}>
                    <LocaleDateInput
                      id={noticeId}
                      value={noticeBy}
                      onChange={setNoticeBy}
                      className={DATE_CLS}
                    />
                  </ContractFormField>
                </div>

                <ContractFormField id={renewalId} label={t("nextRenewal")}>
                  <LocaleDateInput
                    id={renewalId}
                    value={nextRenewal}
                    onChange={setNextRenewal}
                    className={DATE_CLS}
                  />
                </ContractFormField>

                <ContractFormField
                  id={customerId}
                  label={t("customerNumber")}
                  hint={
                    row?.hasCustomerNumber && !customerNumber.trim()
                      ? t("customerNumberHint")
                      : undefined
                  }
                >
                  <Input
                    id={customerId}
                    name="customerNumber"
                    className={INPUT_CLS}
                    autoComplete="off"
                    spellCheck={false}
                    autoCorrect="off"
                    autoCapitalize="off"
                    value={customerNumber}
                    onChange={(event) => setCustomerNumber(event.target.value)}
                  />
                </ContractFormField>

                <ContractFormField id={notesId} label={t("notes")}>
                  <Textarea
                    id={notesId}
                    name="notes"
                    className="budget-form-textarea min-h-[3.5rem]"
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder={t("notesPlaceholder")}
                    autoComplete="off"
                    enterKeyHint="done"
                  />
                </ContractFormField>
              </div>
            </div>
          </details>

          {row ? (
            <div className="budget-form-field">
              <p className={FORM_LABEL}>{t("evidence")}</p>
              <ContractEvidenceList
                bookings={row.evidenceBookings}
                outsideGroups={outsideGroups}
                currency={row.currency}
                formatLocale={formatLocale}
                person={person}
                formId={formId}
                emptyLabel={t("evidenceEmpty")}
                untitled={t("untitled")}
                countLabel={(count) => t("evidenceCount", { count })}
                actionLabel={t("splitAmountAction")}
                openLabel={(payee) => t("evidenceOpenAria", { payee })}
                busy={busy}
                onSplit={
                  onSplitAmount
                    ? (amount) => void splitOutsideAmount(amount)
                    : undefined
                }
              />
            </div>
          ) : null}
        </div>
      </form>

      <BudgetSheetFooter>
        {onDeleted ? (
          <BudgetSheetSecondaryRow className="grid-cols-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="captain-touch h-11 justify-start px-0 text-[var(--captain-crimson)] hover:bg-transparent hover:text-[var(--captain-crimson)] sm:h-9"
              disabled={busy}
              onClick={() => setDeleteOpen(true)}
            >
              {t("deleteContract")}
            </Button>
          </BudgetSheetSecondaryRow>
        ) : null}
        <BudgetSheetFooterSplit
          cancelLabel={t("cancel")}
          onCancel={onCancel}
          submitLabel={row ? t("saveChanges") : t("create")}
          savingLabel={t("saving")}
          saving={busy}
          submitDisabled={nothingToSave || !displayName.trim()}
          formId={formId}
        />
      </BudgetSheetFooter>

      {onDeleted ? (
        <CaptainConfirmDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          title={t("deleteTitle")}
          description={t("deleteDescription")}
          confirmLabel={t("deleteConfirm")}
          cancelLabel={t("cancel")}
          variant="destructive"
          loading={busy}
          onConfirm={() => void handleDelete()}
        />
      ) : null}
    </>
  );
}

export function BudgetContractsFormSheet({
  open,
  row,
  draft = null,
  onOpenChange,
  onSaved,
  onDeleted,
  onSplitAmount,
}: {
  open: boolean;
  row: HouseholdContractRow | null;
  draft?: ContractFormDraft | null;
  onOpenChange: (open: boolean) => void;
  onSaved: FormProps["onSaved"];
  onDeleted?: FormProps["onDeleted"];
  onSplitAmount?: FormProps["onSplitAmount"];
}) {
  return (
    <BudgetSheet open={open} onOpenChange={onOpenChange} dismiss="drag">
      {open ? (
        <BudgetContractsFormFields
          key={
            row?.id ?? draft?.linkedLoanAccountId ?? draft?.displayName ?? "new"
          }
          row={row}
          draft={draft}
          onCancel={() => onOpenChange(false)}
          onSaved={onSaved}
          onDeleted={onDeleted}
          onSplitAmount={onSplitAmount}
        />
      ) : null}
    </BudgetSheet>
  );
}
