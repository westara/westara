"use client";

import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { AccountDeleteDialog } from "@/components/captain/accounts/account-delete-dialog";
import { AccountFormBalanceField } from "@/components/captain/accounts/account-form-balance-field";
import { AccountFormBookFields } from "@/components/captain/accounts/account-form-book-fields";
import { AccountFormCollapsibleSection } from "@/components/captain/accounts/account-form-collapsible-section";
import {
  AccountFormIdentityFields,
  accountHasIdentityDetails,
  identitySectionTitle,
  identitySummaryLine,
} from "@/components/captain/accounts/account-form-identity-fields";
import {
  AccountFormIlliquidFields,
  AccountFormIlliquidMoreSection,
  AccountFormLoanPrincipalFields,
  illiquidHasMoreDetails,
} from "@/components/captain/accounts/account-form-illiquid-fields";
import { AccountFormLevelButton } from "@/components/captain/accounts/account-form-level-button";
import { AccountFormTypeField } from "@/components/captain/accounts/account-form-type-field";
import { AccountFormCreateTypeList } from "@/components/captain/accounts/account-form-type-list";
import {
  accountFormWritePayload,
  accountToFormValues,
  initialAccountFormValues,
} from "@/components/captain/accounts/account-form-values-shared";
import { AccountIbanRemoveAction } from "@/components/captain/accounts/account-iban-remove-action";
import { AccountSavingsFlagField } from "@/components/captain/accounts/account-savings-flag-field";
import { BtcWalletChainField } from "@/components/captain/accounts/btc-wallet-chain-field";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { CaptainDeleteButton } from "@/components/captain/captain-delete-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  accountNativeDiffersFromBase,
  resolveAccountCurrencyOptions,
} from "@/lib/captain/accounts/account-currency-shared";
import {
  accountFormTypePickerKey,
  illiquidFormPickId,
} from "@/lib/captain/accounts/account-form-type-picker-shared";
import { resolveAccountsCreateDescription } from "@/lib/captain/accounts/accounts-empty-copy-shared";
import { accountSettingsLooksEmpty } from "@/lib/captain/accounts/accounts-linked-inventory-shared";
import {
  type AccountFormValues,
  type AccountSettingsRow,
  accountFormTypeHintKind,
  accountIdentityEmptyHintKind,
  accountListIsPortemonnaie,
  accountOffersFullIbanRemoval,
  accountTypeChangeLock,
  accountTypeValuesForSelect,
  slugifyAccountName,
  statementBookMarkAllowed,
} from "@/lib/captain/accounts/accounts-settings-shared";
import { parseBtcWalletChain } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import {
  illiquidCurrencyFieldVisible,
  isIlliquidAccountType,
  isLoanEligibleOther,
} from "@/lib/captain/accounts/illiquid-shared";
import {
  isBtcAccountType,
  isBtcExchangeAccountType,
  isBtcWalletAccountType,
  isCashAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import { bridgeNetWorthTodayYmd } from "@/lib/captain/bridge/family-wealth-window-shared";
import { applyBankImportFleetCashSnapshot } from "@/lib/captain/budget/bank-import-fleet-cash-shared";
import { parseSignedGermanMoneyInput } from "@/lib/captain/core/number-input-shared";
import type { AccountType } from "@/lib/captain/core/types";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import {
  LOGBOOK_FORM_BTN_GOLD,
  LOGBOOK_FORM_INPUT_CLS,
} from "@/lib/captain/reports/logbook-form-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

/** Shared field stack — matches Logbook / hub calm form rhythm. */
const FIELD = "space-y-2";
const FORM_CONTROL = `${LOGBOOK_FORM_INPUT_CLS} captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10`;

/** What became of the balance typed for a new account. */
export type AccountCreatedBalance = "none" | "saved" | "failed";

type AccountFormSheetProps = {
  open: boolean;
  mode: "create" | "edit";
  account: AccountSettingsRow | null;
  /** Portfolio reporting currency — defaults new cash native. */
  portfolioBase?: string;
  defaultAccountType?: AccountType;
  /** Create-only prefilled name (Darlehen from a Vertrag). */
  defaultName?: string;
  /** Dedicated `/accounts?view=illiquid` create/edit — not registry copy. */
  illiquidSurface?: boolean;
  loanOptions?: readonly AccountSettingsRow[];
  existingAccounts?: readonly AccountSettingsRow[];
  /** Create-list Portemonnaie row. Off when the feature flag is off. */
  showPortemonnaie?: boolean;
  /** This write-user already has the one EUR Portemonnaie. */
  portemonnaieTaken?: boolean;
  /** True when that write-user is the signed-in captain. */
  portemonnaieSubjectIsViewer?: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Edit opened from the account overview. Outline button returns there.
   * Header X, overlay, and drag still close via `onOpenChange(false)`.
   */
  onBack?: () => void;
  /** Create list only. Closes this sheet and opens the given-loan form. */
  onOpenLent?: () => void;
  /**
   * Create on a dashboard: type, name, currency and what is on a cash account
   * today (EUR only, like every typed balance). Owner and bank details wait
   * for Konten.
   */
  quick?: boolean;
  /** The caller confirms the new account itself: no toast on top. */
  quietSuccess?: boolean;
  onCreated: (
    account: AccountSettingsRow,
    balance: AccountCreatedBalance,
  ) => void;
  onUpdated: (account: AccountSettingsRow) => void;
  onDeleted: (accountId: string) => void;
};

export function AccountFormSheet({
  open,
  mode,
  account,
  portfolioBase = DEFAULT_PORTFOLIO_BASE,
  defaultAccountType,
  defaultName,
  illiquidSurface = false,
  loanOptions = [],
  existingAccounts = [],
  showPortemonnaie = false,
  portemonnaieTaken = false,
  portemonnaieSubjectIsViewer = true,
  onOpenChange,
  onBack,
  onOpenLent,
  quick = false,
  quietSuccess = false,
  onCreated,
  onUpdated,
  onDeleted,
}: AccountFormSheetProps) {
  const copy = useAccountsCopy();
  const tBalance = useTranslations("accounts.balance");
  const bankCopy = useBankAisCopy();
  const isMobile = useIsMobile();
  const sheetSide = isMobile ? "bottom" : "right";
  const illiquidCreate = mode === "create" && illiquidSurface;
  const { focus } = useCaptainFocus();
  const createDescription = illiquidSurface
    ? copy.illiquid.formDescription
    : resolveAccountsCreateDescription(copy.form, focus);
  const { toastCaptainError } = useCaptainErrorToast();
  const formId = useId();
  const baseCode = portfolioBase.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  const [values, setValues] = useState<AccountFormValues>(() =>
    initialAccountFormValues({
      mode,
      account,
      portfolioBase: baseCode,
      defaultAccountType,
      defaultName,
    }),
  );
  const isBtcAccount = isBtcAccountType(values.accountType);
  const showManualTypeList =
    mode === "create" &&
    !illiquidSurface &&
    accountFormTypePickerKey(values.accountType) != null;
  const showTypeList = showManualTypeList || illiquidCreate;
  const currencyOptions = resolveAccountCurrencyOptions(values.accountType);
  const currencyDiffers = accountNativeDiffersFromBase(
    values.nativeCurrency,
    baseCode,
  );
  const currencyHintId = `${formId}-currency-hint`;
  const identityPanelId = `${formId}-identity-panel`;
  const morePanelId = `${formId}-more-panel`;
  const [saving, setSaving] = useState(false);
  const [balance, setBalance] = useState("");
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const offerFullIbanRemoval =
    mode === "edit" && account != null && accountOffersFullIbanRemoval(account);
  const [identityOpen, setIdentityOpen] = useState(() =>
    accountHasIdentityDetails(
      accountToFormValues(mode === "edit" ? account : null, baseCode),
    ),
  );
  const [moreOpen, setMoreOpen] = useState(() =>
    illiquidHasMoreDetails(
      accountToFormValues(
        mode === "edit" ? account : null,
        baseCode,
        defaultAccountType,
      ),
    ),
  );
  const [typeChosen, setTypeChosen] = useState(
    () => mode !== "create" || (defaultAccountType != null && !illiquidCreate),
  );
  const [typeListExpanded, setTypeListExpanded] = useState(
    () =>
      illiquidCreate ||
      (mode === "create" && !illiquidSurface && defaultAccountType == null),
  );
  const showAccountDetails = !showTypeList || !typeListExpanded;
  const nameInputRef = useRef<HTMLInputElement>(null);
  const typeListRef = useRef<HTMLDivElement>(null);
  const chainListRef = useRef<HTMLDivElement>(null);
  const typeFocusRef = useRef<"name" | "chain" | "type" | null>(null);

  useEffect(() => {
    const target = typeFocusRef.current;
    if (target == null) return;
    typeFocusRef.current = null;
    if (target === "chain") {
      const radio = chainListRef.current?.querySelector<HTMLInputElement>(
        'input[type="radio"]',
      );
      if (radio) {
        radio.focus();
        return;
      }
    }
    if (target === "name" || target === "chain") {
      nameInputRef.current?.focus();
      return;
    }
    if (!typeListExpanded) return;
    typeListRef.current
      ?.querySelector<HTMLInputElement>('input[type="radio"]:checked')
      ?.focus();
  }, [typeListExpanded]);

  const canDelete =
    mode === "edit" && account != null && account.isPortemonnaie !== true;
  const flaggedTin =
    (mode === "edit" &&
      account != null &&
      accountListIsPortemonnaie(account)) ||
    values.asPortemonnaie === true;
  const showBalance =
    quick &&
    mode === "create" &&
    !flaggedTin &&
    isCashAccountType(values.accountType) &&
    values.nativeCurrency.trim().toUpperCase() === "EUR";
  const looksEmpty = account ? accountSettingsLooksEmpty(account) : true;
  const typeChangeInput =
    mode === "edit" && account
      ? {
          from: account.accountType,
          actualsCount: account.actualsCount ?? 0,
          transactionCount: account.transactionCount,
          positionCount: account.positionCount,
          connectionStatus: account.connectionStatus,
          hasBankLink: account.hasBankLink,
          hasWatchOnly: account.hasWatchOnly,
          hasEtoroConnect: account.hasEtoroConnect,
          hasIbkrConnect: account.hasIbkrConnect,
          yourValueSet: account.yourValue != null,
          hasLinkedLoan: Boolean(account.linkedLoanAccountId),
        }
      : null;
  const typeLockReason = typeChangeInput
    ? accountTypeChangeLock(typeChangeInput)
    : null;
  const statementBookLock = (() => {
    if (
      mode !== "edit" ||
      !account ||
      values.accountType !== "bank_portfolio"
    ) {
      return null;
    }
    const current = account.statementBook === true;
    const decision = statementBookMarkAllowed({
      next: !current,
      current,
      transactionCount: account.transactionCount,
      positionCount: account.positionCount,
      statementSleeveCount: account.statementSleeveCount ?? 0,
      connectionStatus: account.connectionStatus,
      hasBankLink: account.hasBankLink,
      hasWatchOnly: account.hasWatchOnly,
      hasEtoroConnect: account.hasEtoroConnect,
      hasWealthapiConnect: account.hasWealthapiConnect,
      hasIbkrConnect: account.hasIbkrConnect,
      liveBookSources: account.liveBookSources,
    });
    if (decision.ok) return null;
    if (decision.reason === "connected") return "connected" as const;
    return current ? ("keep" as const) : ("activity" as const);
  })();
  const typeSelectValues = accountTypeValuesForSelect(typeChangeInput, {
    illiquidOnly: isIlliquidAccountType(
      typeChangeInput?.from ?? values.accountType,
    ),
  });
  const isIlliquid = isIlliquidAccountType(values.accountType);
  const isLoanOther = isLoanEligibleOther({
    accountType: values.accountType,
    remoteKind: account?.aisRemoteKind,
  });
  const takenLoanIds = new Set(
    loanOptions
      .filter(
        (row) =>
          isIlliquidAccountType(row.accountType) &&
          row.linkedLoanAccountId &&
          row.id !== account?.id,
      )
      .map((row) => row.linkedLoanAccountId as string),
  );
  const eligibleLoans = loanOptions.filter(
    (row) =>
      row.id !== account?.id &&
      isLoanEligibleOther({
        accountType: row.accountType,
        remoteKind: row.aisRemoteKind,
      }) &&
      !takenLoanIds.has(row.id),
  );
  // btc_wallet: no identity fields left (wallet ref retired — fingerprint lives in Watch-only).
  const showIdentitySection =
    isCashAccountType(values.accountType) ||
    values.accountType === "bank_portfolio" ||
    isBtcExchangeAccountType(values.accountType);

  const typeHintKind = accountFormTypeHintKind(values.accountType);
  const identityEmptyHintKind = accountIdentityEmptyHintKind(
    values.accountType,
  );
  const typeHint =
    typeHintKind === "cash"
      ? copy.form.fields.cashTypeHint
      : typeHintKind === "depot"
        ? copy.form.fields.depotTypeHint
        : typeHintKind === "wallet"
          ? copy.form.fields.walletTypeHint
          : typeHintKind === "exchange"
            ? copy.form.fields.exchangeTypeHint
            : typeHintKind === "loan"
              ? copy.form.fields.loanTypeHint
              : typeHintKind === "membership"
                ? copy.form.fields.membershipTypeHint
                : typeHintKind === "other"
                  ? copy.form.fields.otherTypeHint
                  : typeHintKind === "illiquid"
                    ? copy.form.fields.illiquidTypeHint
                    : null;
  const identityEmptyHint =
    identityEmptyHintKind === "cash"
      ? copy.form.fields.cashIdentityEmptyHint
      : identityEmptyHintKind === "depot"
        ? copy.form.fields.depotIdentityEmptyHint
        : identityEmptyHintKind === "exchange"
          ? copy.form.fields.exchangeIdentityEmptyHint
          : null;
  const identityTitle = identitySectionTitle(values.accountType, {
    bankIdentity: copy.form.fields.bankIdentity,
    brokerIdentity: copy.form.fields.brokerIdentity,
    exchangeIdentity: copy.form.fields.exchangeIdentity,
    walletIdentity: copy.form.fields.walletIdentity,
    identityOptional: copy.form.fields.identityOptional,
  });
  const identitySummary = identitySummaryLine(values);
  const linkedLoanName = values.linkedLoanAccountId
    ? (eligibleLoans.find((row) => row.id === values.linkedLoanAccountId)
        ?.name ?? null)
    : null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (showTypeList && typeListExpanded) return;
    const name = values.name.trim();
    if (!name || !slugifyAccountName(name)) {
      toast.error(
        isIlliquid
          ? copy.illiquid.toastInvalidName
          : copy.form.toast.invalidName,
      );
      return;
    }

    const walletChain = isBtcWalletAccountType(values.accountType)
      ? parseBtcWalletChain(values.network)
      : null;
    if (isBtcWalletAccountType(values.accountType) && walletChain == null) {
      toast.error(copy.form.toast.chainRequired);
      chainListRef.current
        ?.querySelector<HTMLInputElement>('input[type="radio"]')
        ?.focus();
      return;
    }
    const balanceAmount =
      showBalance && balance.trim() ? parseSignedGermanMoneyInput(balance) : 0;
    if (balanceAmount == null) {
      setBalanceError(tBalance("invalid"));
      return;
    }
    const saveBalance = showBalance && balance.trim() !== "";
    const payload = accountFormWritePayload({
      mode,
      name,
      values,
      baseCode,
      isIlliquid,
      isLoanOther,
      initialIban: mode === "edit" ? (account?.iban ?? "") : "",
      initialAccountType:
        mode === "edit" ? (account?.accountType ?? null) : null,
      walletChain,
    });

    await withBusy(setSaving, async () => {
      try {
        if (mode === "create") {
          const data = await captainFetchJson<{ account?: AccountSettingsRow }>(
            withHouseholdPersonQuery("/api/settings/accounts"),
            {
              method: "POST",
              body: JSON.stringify(payload),
            },
          );
          if (!data.account) {
            toast.error(
              isIlliquid
                ? copy.illiquid.toastCouldNotAdd
                : copy.form.toast.couldNotAdd,
              {
                description: copy.form.toast.failedCreate,
              },
            );
            return;
          }
          const saved = saveBalance
            ? await applyBankImportFleetCashSnapshot({
                accountId: data.account.id,
                balanceEur: balanceAmount,
                asOfDate: bridgeNetWorthTodayYmd(),
                notesKind: "snapshot",
                fallbackError: tBalance("saveFailed"),
              })
            : null;
          onCreated(
            data.account,
            saved == null ? "none" : saved.ok ? "saved" : "failed",
          );
          if (!quietSuccess && !values.asPortemonnaie) {
            toast.success(
              isIlliquid ? copy.illiquid.toastAdded : copy.form.toast.added,
            );
          }
          if (saved && !saved.ok) toast.error(saved.error);
          onOpenChange(false);
          return;
        }

        if (!account) return;

        const data = await captainFetchJson<{ account?: AccountSettingsRow }>(
          withHouseholdPersonQuery(`/api/settings/accounts/${account.id}`),
          {
            method: "PATCH",
            body: JSON.stringify(payload),
          },
        );
        if (!data.account) {
          toast.error(
            isIlliquid
              ? copy.illiquid.toastCouldNotSave
              : copy.form.toast.couldNotSave,
            {
              description: copy.form.toast.failedUpdate,
            },
          );
          return;
        }
        onUpdated(data.account);
        toast.success(
          isIlliquid ? copy.illiquid.toastUpdated : copy.form.toast.updated,
        );
        onOpenChange(false);
      } catch (err) {
        toastCaptainError(
          mode === "create"
            ? isIlliquid
              ? copy.illiquid.toastCouldNotAdd
              : copy.form.toast.couldNotAdd
            : isIlliquid
              ? copy.illiquid.toastCouldNotSave
              : copy.form.toast.couldNotSave,
          err,
          { fallbackMessage: copy.form.toast.unknownError },
        );
      }
    });
  }

  function setDeleteDialog(open: boolean) {
    setDeleteDialogOpen(open);
  }

  async function handleDelete(input: {
    deleteLinked: boolean;
    reassignToAccountId?: string;
  }) {
    if (!account) return;
    if (
      !looksEmpty &&
      !input.deleteLinked &&
      !input.reassignToAccountId?.trim()
    ) {
      return;
    }

    await withBusy(setSaving, async () => {
      try {
        const deleted = await captainFetchJson<{
          scheduled?: boolean;
          originId?: string | null;
        }>(withHouseholdPersonQuery(`/api/settings/accounts/${account.id}`), {
          method: "DELETE",
          body: JSON.stringify({
            deleteLinked: input.deleteLinked,
            ...(input.reassignToAccountId
              ? { reassignToAccountId: input.reassignToAccountId }
              : {}),
          }),
        });
        onDeleted(account.id);
        toast.success(
          isIlliquid
            ? copy.illiquid.toastRemoved
            : input.reassignToAccountId
              ? copy.form.toast.reassigned
              : copy.form.toast.removed,
        );
        if (deleted.scheduled) {
          toast.message(bankCopy.disconnectPendingHint);
        }
        onOpenChange(false);
      } catch (err) {
        toastCaptainError(
          isIlliquid
            ? copy.illiquid.toastCouldNotDelete
            : copy.form.toast.couldNotDelete,
          err,
          {
            fallbackMessage: copy.form.toast.unknownError,
          },
        );
      }
    });
    setDeleteDialogOpen(false);
  }

  return (
    <>
      <Sheet
        open={open}
        disablePointerDismissal={deleteDialogOpen}
        onOpenChange={onOpenChange}
      >
        <SheetContent
          side={sheetSide}
          dismiss="drag"
          // Straight to the name with a keyboard; a phone keeps the form in view.
          initialFocus={quick && !isMobile ? nameInputRef : undefined}
          data-testid="account-form-sheet"
          className={cn(
            "accounts-hub-sheet captain-sheet flex w-full flex-col overflow-hidden border-[var(--captain-gold)]/15 bg-card p-0",
            sheetSide === "bottom"
              ? "max-h-[95dvh] rounded-t-2xl border-t pb-[env(safe-area-inset-bottom)]"
              : "border-l sm:max-w-md",
          )}
        >
          <SheetHeader className="shrink-0 space-y-1 border-b border-border/30 px-6 py-5 pr-12 text-left md:px-7">
            {quick ? null : (
              <p className="captain-type-label text-[var(--captain-gold-dim)]">
                {mode === "create"
                  ? illiquidSurface
                    ? copy.illiquid.formEyebrow
                    : copy.form.eyebrowNew
                  : isIlliquid
                    ? copy.illiquid.eyebrowEdit
                    : copy.form.eyebrowEdit}
              </p>
            )}
            <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
              {mode === "create"
                ? illiquidSurface
                  ? copy.illiquid.formTitle
                  : copy.form.titleCreate
                : account?.name}
            </SheetTitle>
            {mode === "create" && !showTypeList ? (
              <SheetDescription className="text-[0.9375rem] leading-snug text-muted-foreground sm:text-sm">
                {createDescription}
              </SheetDescription>
            ) : (
              <SheetDescription className="sr-only">
                {mode === "create"
                  ? quick
                    ? createDescription
                    : copy.form.eyebrowNew
                  : isIlliquid
                    ? copy.illiquid.eyebrowEdit
                    : copy.form.eyebrowEdit}
              </SheetDescription>
            )}
          </SheetHeader>

          <form
            id={formId}
            className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-6 md:px-7"
            onSubmit={(event) => void handleSubmit(event)}
          >
            {showTypeList ? (
              <AccountFormCreateTypeList
                formId={formId}
                illiquid={illiquidCreate}
                typeChosen={typeChosen}
                values={values}
                manualTypes={typeSelectValues}
                saving={saving}
                expanded={typeListExpanded}
                listRef={typeListRef}
                baseCode={baseCode}
                showPortemonnaie={showPortemonnaie}
                portemonnaieTaken={portemonnaieTaken}
                portemonnaieSubjectIsViewer={portemonnaieSubjectIsViewer}
                onOpenLent={onOpenLent}
                onPick={() => setTypeChosen(true)}
                onValues={setValues}
                onExpand={() => {
                  typeFocusRef.current = "type";
                  setTypeListExpanded(true);
                }}
                onCollapse={(picked) => {
                  const chainReady =
                    picked === "btc_wallet" &&
                    parseBtcWalletChain(values.network) != null;
                  typeFocusRef.current =
                    picked === "btc_wallet" && !chainReady ? "chain" : "name";
                  setTypeListExpanded(false);
                }}
              />
            ) : null}

            {showAccountDetails ? (
              <>
                <div className={FIELD}>
                  <Label htmlFor={`${formId}-name`}>
                    {isIlliquid ? copy.illiquid.name : copy.form.fields.name}
                  </Label>
                  <Input
                    ref={nameInputRef}
                    id={`${formId}-name`}
                    data-testid="account-name-input"
                    value={values.name}
                    onChange={(event) =>
                      setValues((prev) => ({
                        ...prev,
                        name: event.target.value,
                      }))
                    }
                    placeholder={
                      isIlliquid
                        ? copy.illiquid.namePlaceholderFor(
                            illiquidFormPickId(values),
                          )
                        : values.asPortemonnaie
                          ? copy.form.typePicker.portemonnaiePlaceholder
                          : isBtcWalletAccountType(values.accountType) &&
                              parseBtcWalletChain(values.network) === "xbt"
                            ? copy.form.fields.chainXbtPlaceholder
                            : showTypeList
                              ? copy.form.typePicker.placeholder(
                                  values.accountType,
                                )
                              : copy.form.fields.namePlaceholder
                    }
                    maxLength={128}
                    disabled={saving}
                    required
                    className={FORM_CONTROL}
                  />
                </div>

                {showBalance ? (
                  <AccountFormBalanceField
                    formId={formId}
                    value={balance}
                    error={balanceError}
                    disabled={saving}
                    onChange={(next) => {
                      setBalance(next);
                      setBalanceError(null);
                    }}
                  />
                ) : null}

                {isBtcWalletAccountType(values.accountType) ? (
                  <BtcWalletChainField
                    formId={formId}
                    listRef={chainListRef}
                    value={parseBtcWalletChain(values.network) ?? ""}
                    locked={typeLockReason != null}
                    disabled={saving}
                    onChange={(chain) =>
                      setValues((prev) => ({ ...prev, network: chain }))
                    }
                  />
                ) : null}

                {showTypeList ? null : (
                  <AccountFormTypeField
                    formId={formId}
                    values={values}
                    typeValues={typeSelectValues}
                    lockReason={typeLockReason}
                    hint={mode === "create" && !isIlliquid ? typeHint : null}
                    isIlliquid={isIlliquid}
                    flaggedTin={flaggedTin}
                    baseCode={baseCode}
                    saving={saving}
                    onValues={setValues}
                  />
                )}

                {isIlliquid ? (
                  <AccountFormIlliquidFields
                    formId={formId}
                    values={values}
                    eligibleLoans={eligibleLoans}
                    saving={saving}
                    section="core"
                    onChange={(patch) =>
                      setValues((prev) => ({ ...prev, ...patch }))
                    }
                  />
                ) : null}

                {isLoanOther ? (
                  <AccountFormLoanPrincipalFields
                    formId={formId}
                    values={values}
                    saving={saving}
                    connected={account?.connectionStatus === "connected"}
                    onChange={(patch) =>
                      setValues((prev) => ({ ...prev, ...patch }))
                    }
                  />
                ) : null}

                <AccountFormBookFields
                  formId={formId}
                  values={values}
                  saving={saving}
                  baseCode={baseCode}
                  currencyHintId={currencyHintId}
                  currencyOptions={currencyOptions}
                  currencyDiffers={currencyDiffers}
                  isBtcAccount={isBtcAccount}
                  isIlliquid={isIlliquid}
                  flaggedTin={flaggedTin}
                  showTypeList={showTypeList}
                  showOwner={!quick}
                  statementBookLock={statementBookLock}
                  onChange={(patch) =>
                    setValues((prev) => ({ ...prev, ...patch }))
                  }
                />

                {flaggedTin ? null : (
                  <AccountSavingsFlagField
                    mode={mode}
                    formId={formId}
                    accountType={values.accountType}
                    name={values.name}
                    savingsAccount={values.savingsAccount}
                    statementBook={values.statementBook}
                    label={copy.form.fields.savingsAccount}
                    hint={copy.form.fields.savingsAccountHint}
                    disabled={saving}
                    onChange={(savingsAccount) =>
                      setValues((prev) => ({ ...prev, savingsAccount }))
                    }
                  />
                )}

                {isIlliquid ? (
                  <AccountFormIlliquidMoreSection
                    formId={formId}
                    values={values}
                    eligibleLoans={eligibleLoans}
                    saving={saving}
                    open={moreOpen}
                    panelId={morePanelId}
                    loanName={linkedLoanName}
                    currency={
                      illiquidCurrencyFieldVisible(
                        baseCode,
                        values.nativeCurrency,
                      )
                        ? {
                            options: currencyOptions,
                            hint: currencyDiffers
                              ? copy.form.fields.accountCurrencyFxHint(
                                  values.nativeCurrency,
                                  baseCode,
                                )
                              : copy.illiquid.nativeCurrencyHint,
                            hintId: currencyHintId,
                          }
                        : null
                    }
                    onOpenChange={setMoreOpen}
                    onChange={(patch) =>
                      setValues((prev) => ({ ...prev, ...patch }))
                    }
                  />
                ) : null}

                {showIdentitySection && !isIlliquid && !flaggedTin && !quick ? (
                  <AccountFormCollapsibleSection
                    title={identityTitle}
                    open={identityOpen}
                    onToggle={() => setIdentityOpen((open) => !open)}
                    panelId={identityPanelId}
                    toggleShow={copy.form.fields.identityShow}
                    toggleHide={copy.form.fields.identityHide}
                    summary={identitySummary ?? identityEmptyHint ?? ""}
                  >
                    <AccountFormIdentityFields
                      formId={formId}
                      values={values}
                      saving={saving}
                      onChange={(patch) =>
                        setValues((prev) => ({ ...prev, ...patch }))
                      }
                      ibanRemoveAction={
                        offerFullIbanRemoval && account ? (
                          <AccountIbanRemoveAction
                            accountId={account.id}
                            disabled={saving}
                            describedById={`${formId}-iban-hint`}
                            onUpdated={onUpdated}
                          />
                        ) : null
                      }
                    />
                  </AccountFormCollapsibleSection>
                ) : null}
              </>
            ) : null}
          </form>

          <SheetFooter className="accounts-hub-footer shrink-0 gap-3 border-t border-border/30 px-6 py-4 md:px-7 sm:flex-col sm:items-stretch">
            {mode === "edit" && canDelete ? (
              <CaptainDeleteButton
                disabled={saving}
                onClick={() => setDeleteDialog(true)}
              >
                {isIlliquid
                  ? copy.illiquid.deleteCta
                  : copy.form.actions.deleteAccount}
              </CaptainDeleteButton>
            ) : null}

            <CaptainDecisionRow>
              <AccountFormLevelButton
                nested={
                  (showTypeList && !typeListExpanded) ||
                  (onBack != null && !showTypeList)
                }
                saving={saving}
                backLabel={copy.form.actions.back}
                cancelLabel={copy.form.actions.cancel}
                onBack={() => {
                  if (showTypeList && !typeListExpanded) {
                    typeFocusRef.current = "type";
                    setTypeListExpanded(true);
                    return;
                  }
                  onBack?.();
                }}
                onClose={() => onOpenChange(false)}
              />
              <Button
                type="submit"
                form={formId}
                variant="gold"
                className={cn(
                  LOGBOOK_FORM_BTN_GOLD,
                  "captain-touch h-11 min-h-11 w-full flex-1 gap-2 sm:h-10 sm:min-h-10",
                )}
                disabled={saving || (showTypeList && typeListExpanded)}
              >
                {saving ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : null}
                {mode === "create"
                  ? illiquidSurface
                    ? copy.illiquid.addCta
                    : copy.form.actions.addAccount
                  : copy.form.actions.saveChanges}
              </Button>
            </CaptainDecisionRow>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <AccountDeleteDialog
        key={deleteDialogOpen ? `del-${account?.id ?? "open"}` : "del-closed"}
        open={deleteDialogOpen}
        account={account}
        existingAccounts={existingAccounts}
        saving={saving}
        onOpenChange={setDeleteDialog}
        onConfirm={(input) => void handleDelete(input)}
      />
    </>
  );
}
