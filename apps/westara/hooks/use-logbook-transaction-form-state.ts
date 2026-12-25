"use client";

import {
  type SetStateAction,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { AccountPickerOption } from "@/components/captain/account-picker";
import {
  defaultSymbolForAccountType,
  defaultTransactionTypeForAccountType,
  isBtcWalletAccountType,
  isLedgerLogbookAccountType,
  ledgerAmountUnitForAccountType,
  ledgerCurrencyForAccountType,
  normalizeLedgerTransactionType,
  orderedTransactionTypesForAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import type { TransactionType } from "@/lib/captain/core/types";
import {
  type InstrumentSetupValues,
  normalizeInstrumentSymbol,
  type UserInstrumentRow,
} from "@/lib/captain/pricing/instrument-shared";
import { isBtcExchangeOpeningBalanceForm } from "@/lib/captain/reports/logbook-btc-opening-shared";
import {
  isStockSplitTransactionType,
  type LogbookFormValues,
  normalizeLedgerSubmitValues,
  resolveLogbookCurrencyOnAccountChange,
  shouldShowLogbookInstrumentFeed,
  stockSplitFormDefaults,
  stockSplitNotesRepairHint,
  toFormValues,
} from "@/lib/captain/reports/logbook-form-shared";
import { LOGBOOK_FORM_TYPE_ICONS } from "@/lib/captain/reports/logbook-form-ui-shared";
import {
  bindLogbookInstrumentForSymbol,
  type LogbookInstrumentAfterSymbolChange,
  resolveLogbookInstrumentAfterSymbolChange,
  shouldAttachInstrumentForLogbookForm,
  transactionTypesForLogbookMenu,
} from "@/lib/captain/reports/logbook-instrument-attach-shared";
import type { LogbookRow } from "@/lib/captain/reports/logbook-shared";

export type LogbookFormAccount = {
  id: string;
  name: string;
  color: string | null;
  accountType?: string | null;
  nativeCurrency?: string;
  network?: string | null;
  ownerLabel?: string | null;
  institutionName?: string | null;
  ibanLast4?: string | null;
  institutionLogoUrl?: string | null;
  statementBook?: boolean | null;
};

export type UseLogbookTransactionFormStateInput = {
  open: boolean;
  isCreate: boolean;
  transaction: LogbookRow | null;
  accounts: LogbookFormAccount[];
  knownInstruments: UserInstrumentRow[];
  defaultAccountId?: string;
  defaultTransactionType?: TransactionType;
  defaultSymbol?: string;
  defaultQuantity?: string;
  defaultAmountEur?: string;
  defaultNotes?: string;
  portfolioBase: string;
  typeFilterLabel: (type: string, accountType?: string | null) => string;
  /** Fired when symbol debounce adopts a different known instrument (clear attach errors). */
  onSymbolSynced?: () => void;
};

/**
 * Form values, instrument draft setup, account/type handlers, and attach flags
 * for the logbook trade sheet — keeps the sheet shell presentation-focused.
 */
export function useLogbookTransactionFormState(
  input: UseLogbookTransactionFormStateInput,
) {
  const {
    open,
    isCreate,
    transaction,
    accounts,
    knownInstruments,
    defaultAccountId,
    defaultTransactionType,
    defaultSymbol,
    defaultQuantity,
    defaultAmountEur,
    defaultNotes,
    portfolioBase,
    typeFilterLabel,
    onSymbolSynced,
  } = input;

  const formValueOptions = useMemo(
    () => ({ baseCurrency: portfolioBase }),
    [portfolioBase],
  );

  const lastSyncedSymbolRef = useRef("");
  const userEditedRef = useRef(false);
  const currencyTouchedRef = useRef(false);
  /** Stable callback ref — avoid re-arming symbol debounce every parent render. */
  const onSymbolSyncedRef = useRef(onSymbolSynced);
  useEffect(() => {
    onSymbolSyncedRef.current = onSymbolSynced;
  }, [onSymbolSynced]);
  /**
   * Latest bind for the nickname debounce. Synced from state after render so
   * WKN edits do not re-arm the timer.
   */
  const instrumentBindRef = useRef<LogbookInstrumentAfterSymbolChange | null>(
    null,
  );

  const touchValues = (action: SetStateAction<LogbookFormValues>) => {
    userEditedRef.current = true;
    setValues(action);
  };

  /**
   * Copy: the sheet switches to create mode with the current values. Treat them
   * as user input so the create-mode reset below keeps them.
   */
  const markCopyDraft = () => {
    userEditedRef.current = true;
  };

  const [values, setValues] = useState<LogbookFormValues>(() =>
    toFormValues(
      isCreate ? null : transaction,
      defaultAccountId ?? accounts[0]?.id,
      defaultTransactionType ?? "buy",
      accounts,
      formValueOptions,
    ),
  );

  const [instrumentBind, setInstrumentBind] =
    useState<LogbookInstrumentAfterSymbolChange>(() => {
      const initial = toFormValues(
        isCreate ? null : transaction,
        defaultAccountId ?? accounts[0]?.id,
        defaultTransactionType ?? "buy",
        accounts,
        formValueOptions,
      );
      const account = accounts.find((entry) => entry.id === initial.accountId);
      return bindLogbookInstrumentForSymbol(
        initial.symbol,
        account?.accountType,
        knownInstruments,
      );
    });
  const instrumentSetup = instrumentBind.setup;
  const boundInstrumentSymbol = instrumentBind.boundSymbol;

  const applyBoundInstrument = useCallback(
    (next: LogbookInstrumentAfterSymbolChange) => {
      setInstrumentBind(next);
    },
    [],
  );

  const touchInstrumentSetup = useCallback((next: InstrumentSetupValues) => {
    setInstrumentBind((prev) => ({ ...prev, setup: next }));
  }, []);

  useEffect(() => {
    instrumentBindRef.current = instrumentBind;
  }, [instrumentBind]);

  const selectedAccount = useMemo(
    () => accounts.find((entry) => entry.id === values.accountId) ?? null,
    [accounts, values.accountId],
  );
  const selectedAccountType = selectedAccount?.accountType;
  const isLedgerAccount = isLedgerLogbookAccountType(selectedAccountType);
  const isStockSplit = isStockSplitTransactionType(values.transactionType);
  const ledgerAmountUnit = ledgerAmountUnitForAccountType(
    selectedAccountType,
    values.currency,
    selectedAccount?.network,
  );

  const accountPickerOptions = useMemo<AccountPickerOption[]>(
    () =>
      accounts
        .filter(
          (account) =>
            account.statementBook !== true ||
            (!isCreate && account.id === values.accountId),
        )
        .map((account) => ({
          id: account.id,
          name: account.name,
          color: account.color,
          accountType: account.accountType,
          network: account.network ?? null,
          ownerLabel: account.ownerLabel ?? null,
          institutionName: account.institutionName ?? null,
          ibanLast4: account.ibanLast4 ?? null,
          institutionLogoUrl: account.institutionLogoUrl ?? null,
          statementBook: account.statementBook ?? null,
        })),
    [accounts, isCreate, values.accountId],
  );

  const transactionTypeOptions = useMemo(() => {
    const ordered = orderedTransactionTypesForAccountType(selectedAccountType);
    const valuesList = transactionTypesForLogbookMenu(
      ordered,
      values.transactionType,
      { isCreate },
    );
    return valuesList.map((value) => ({
      value,
      label: typeFilterLabel(value, selectedAccountType),
      icon: LOGBOOK_FORM_TYPE_ICONS[value],
    }));
  }, [selectedAccountType, typeFilterLabel, isCreate, values.transactionType]);

  const normalizedSymbol = useMemo(
    () => normalizeInstrumentSymbol(values.symbol),
    [values.symbol],
  );
  const isBtcExchangeOpening = isBtcExchangeOpeningBalanceForm(
    selectedAccountType,
    values.transactionType,
    normalizedSymbol || values.symbol,
  );
  const showInstrumentFeedUi = shouldShowLogbookInstrumentFeed(
    selectedAccountType,
    normalizedSymbol,
    values.transactionType,
  );
  const storedInstrument = useMemo(() => {
    if (boundInstrumentSymbol) {
      const live = knownInstruments.find(
        (instrument) =>
          instrument.symbol === boundInstrumentSymbol ||
          instrument.symbol.toUpperCase() === boundInstrumentSymbol,
      );
      if (live) return live;
    }
    return instrumentBind.boundInstrument;
  }, [knownInstruments, boundInstrumentSymbol, instrumentBind.boundInstrument]);
  const needsInstrumentSetup = useMemo(
    () =>
      shouldAttachInstrumentForLogbookForm({
        accountType: selectedAccountType,
        symbol: values.symbol,
        transactionType: values.transactionType,
        storedInstrument,
        isCreate,
        originalSymbol: transaction?.symbol ?? null,
        instrumentSetup,
      }),
    [
      selectedAccountType,
      values.symbol,
      values.transactionType,
      storedInstrument,
      isCreate,
      transaction?.symbol,
      instrumentSetup,
    ],
  );

  const splitRepairHint = useMemo(
    () => (transaction ? stockSplitNotesRepairHint(transaction) : null),
    [transaction],
  );

  useEffect(() => {
    if (!open) {
      userEditedRef.current = false;
      currencyTouchedRef.current = false;
      return;
    }
    if (!isCreate && transaction) {
      if (userEditedRef.current) return;
      const next = toFormValues(
        transaction,
        defaultAccountId ?? accounts[0]?.id,
        defaultTransactionType ?? "buy",
        accounts,
        formValueOptions,
      );
      startTransition(() => {
        setValues(next);
        const account = accounts.find((entry) => entry.id === next.accountId);
        applyBoundInstrument(
          bindLogbookInstrumentForSymbol(
            next.symbol,
            account?.accountType,
            knownInstruments,
          ),
        );
        lastSyncedSymbolRef.current = next.symbol.trim().toUpperCase();
      });
      return;
    }
    if (!isCreate) return;
    if (userEditedRef.current) return;
    const next = toFormValues(
      null,
      defaultAccountId ?? accounts[0]?.id,
      defaultTransactionType ?? "buy",
      accounts,
      formValueOptions,
    );
    if (defaultSymbol?.trim()) {
      next.symbol = defaultSymbol.trim().toUpperCase();
    }
    if (defaultQuantity?.trim()) {
      next.quantity = defaultQuantity.trim();
    }
    if (defaultAmountEur?.trim()) {
      next.amountEur = defaultAmountEur.trim();
    } else if (
      defaultQuantity?.trim() &&
      isLedgerLogbookAccountType(
        accounts.find((entry) => entry.id === next.accountId)?.accountType,
      )
    ) {
      next.amountEur = defaultQuantity.trim();
    }
    if (defaultNotes?.trim()) {
      next.notes = defaultNotes.trim();
    }
    startTransition(() => {
      setValues(next);
      const account = accounts.find((entry) => entry.id === next.accountId);
      applyBoundInstrument(
        bindLogbookInstrumentForSymbol(
          next.symbol,
          account?.accountType,
          knownInstruments,
        ),
      );
      lastSyncedSymbolRef.current = "";
    });
  }, [
    open,
    isCreate,
    transaction,
    defaultAccountId,
    defaultTransactionType,
    defaultSymbol,
    defaultQuantity,
    defaultAmountEur,
    defaultNotes,
    accounts,
    formValueOptions,
    knownInstruments,
    applyBoundInstrument,
  ]);

  useEffect(() => {
    if (!open) return;
    if (lastSyncedSymbolRef.current === normalizedSymbol) return;
    const timer = setTimeout(() => {
      lastSyncedSymbolRef.current = normalizedSymbol;
      const account = accounts.find((entry) => entry.id === values.accountId);
      const current = instrumentBindRef.current;
      if (!current) return;
      const resolved = resolveLogbookInstrumentAfterSymbolChange({
        nextSymbol: values.symbol,
        accountType: account?.accountType,
        knownInstruments,
        boundSymbol: current.boundSymbol,
        boundInstrument: current.boundInstrument,
        currentSetup: current.setup,
      });
      if (
        resolved.setup !== current.setup ||
        resolved.boundSymbol !== current.boundSymbol ||
        resolved.boundInstrument !== current.boundInstrument
      ) {
        applyBoundInstrument(resolved);
        if (resolved.setup !== current.setup) {
          onSymbolSyncedRef.current?.();
        }
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [
    open,
    normalizedSymbol,
    values.symbol,
    values.accountId,
    accounts,
    knownInstruments,
    applyBoundInstrument,
  ]);

  function syncInstrumentDefaults(symbol: string, accountId: string) {
    const account = accounts.find((entry) => entry.id === accountId);
    applyBoundInstrument(
      bindLogbookInstrumentForSymbol(
        symbol,
        account?.accountType,
        knownInstruments,
      ),
    );
  }

  function applyAccountDefaults(
    accountId: string,
    options?: { force?: boolean },
  ) {
    const account = accounts.find((entry) => entry.id === accountId);
    const accountType = account?.accountType;
    const accountDefaultSymbol = defaultSymbolForAccountType(
      accountType,
      isBtcWalletAccountType(accountType)
        ? portfolioBase
        : (account?.nativeCurrency ?? portfolioBase),
      account?.network,
    );
    const defaultType = defaultTransactionTypeForAccountType(accountType);
    const lockLedgerSymbol = isLedgerLogbookAccountType(accountType);

    const prev = values;
    const nextSymbol =
      options?.force || !prev.symbol.trim() || lockLedgerSymbol
        ? accountDefaultSymbol
        : prev.symbol;
    const nextType = normalizeLedgerTransactionType(
      accountType,
      options?.force && isCreate
        ? defaultType
        : prev.transactionType || defaultType,
    );
    const accountCurrency = ledgerCurrencyForAccountType(
      accountType,
      isBtcWalletAccountType(accountType)
        ? portfolioBase
        : account?.nativeCurrency,
    );
    const next = {
      ...prev,
      accountId,
      symbol: nextSymbol,
      transactionType: nextType,
      currency: isBtcExchangeOpeningBalanceForm(
        accountType,
        nextType,
        nextSymbol,
      )
        ? portfolioBase
        : resolveLogbookCurrencyOnAccountChange({
            prevAccountId: prev.accountId,
            nextAccountId: accountId,
            prevCurrency: prev.currency,
            accountCurrency,
            forceApply: options?.force ?? false,
            isCreate,
            currencyTouched: currencyTouchedRef.current,
          }),
    };
    touchValues(
      normalizeLedgerSubmitValues(
        next,
        accountType,
        portfolioBase,
        account?.network,
      ),
    );
    syncInstrumentDefaults(nextSymbol, accountId);
  }

  function handleTransactionTypeChange(next: TransactionType) {
    touchValues((prev) => {
      const account = accounts.find((entry) => entry.id === prev.accountId);
      const lockBtcSymbol = isBtcExchangeOpeningBalanceForm(
        account?.accountType,
        next,
        "BTC",
      );

      if (next === "stock_split") {
        return {
          ...prev,
          transactionType: next,
          ...stockSplitFormDefaults(prev),
        };
      }
      if (prev.transactionType === "stock_split") {
        return {
          ...prev,
          transactionType: next,
          symbol: lockBtcSymbol ? "BTC" : prev.symbol,
          splitFromQty: "",
          splitToQty: "",
          amountEur: "",
        };
      }
      return {
        ...prev,
        transactionType: next,
        symbol: lockBtcSymbol ? "BTC" : prev.symbol,
        currency: lockBtcSymbol ? portfolioBase : prev.currency,
      };
    });
  }

  function handleSplitQtyChange(
    field: "splitFromQty" | "splitToQty",
    raw: string,
  ) {
    touchValues((prev) => {
      const next = { ...prev, [field]: raw };
      if (field === "splitToQty") {
        next.quantity = raw;
      }
      return next;
    });
  }

  return {
    values,
    touchValues,
    markCopyDraft,
    instrumentSetup,
    setInstrumentSetup: touchInstrumentSetup,
    lastSyncedSymbolRef,
    currencyTouchedRef,
    selectedAccount,
    selectedAccountType,
    isLedgerAccount,
    isStockSplit,
    ledgerAmountUnit,
    accountPickerOptions,
    transactionTypeOptions,
    normalizedSymbol,
    isBtcExchangeOpening,
    showInstrumentFeedUi,
    storedInstrument,
    needsInstrumentSetup,
    splitRepairHint,
    applyAccountDefaults,
    handleTransactionTypeChange,
    handleSplitQtyChange,
  };
}
