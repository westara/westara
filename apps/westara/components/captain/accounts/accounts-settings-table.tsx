"use client";

import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { AccountDetailSheet } from "@/components/captain/account-detail-sheet";
import { AccountFormSheet } from "@/components/captain/account-form-sheet";
import { AccountsNetWorthBand } from "@/components/captain/accounts/accounts-net-worth-band";
import {
  AccountsEmptyState,
  AccountsIntegrationsFooter,
  IlliquidEmptyState,
} from "@/components/captain/accounts/accounts-settings-empty";
import { AccountsSliceFilter } from "@/components/captain/accounts/accounts-slice-filter";
import { computeAccountsStats } from "@/components/captain/accounts/accounts-summary-stats";
import { AccountsTableUtilityBar } from "@/components/captain/accounts/accounts-table-utility-bar";
import { IlliquidInventoryStrip } from "@/components/captain/accounts/illiquid-inventory-strip";
import { ReceivablesSurface } from "@/components/captain/accounts/receivables-surface";
import {
  ACCOUNT_SORT_DEFAULT,
  ACCOUNT_SORT_DEFAULT_DESC,
  type AccountSortKey,
  AccountsDesktopTable,
} from "@/components/captain/accounts-desktop-table";
import { AccountsMobileCards } from "@/components/captain/accounts-mobile-cards";
import { AccountsPageToolbar } from "@/components/captain/accounts-page-toolbar";
import { BankAisAccountsWhisper } from "@/components/captain/bank-ais/bank-ais-actuals-whisper";
import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { HouseholdPersonFilterChip } from "@/components/captain/household/household-person-filter-chip";
import { AccountsPageNotices } from "@/components/captain/notices/notice-surfaces";
import { toggleTableSort } from "@/components/captain/table-sort-head";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { useAccountsRefresh } from "@/hooks/use-accounts-refresh";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useOpenAccountMerges } from "@/hooks/use-open-account-merges";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { eurPortemonnaieSlotTaken } from "@/lib/captain/accounts/account-form-type-picker-shared";
import { accountMergeHiddenDropIds } from "@/lib/captain/accounts/account-merge-preview-shared";
import {
  type AccountsNetWorthGroup,
  type AccountsNetWorthMarketBook,
  filterAccountsByRingGroup,
  toggleRingGroup,
} from "@/lib/captain/accounts/accounts-net-worth-ring-shared";
import {
  accountOwnerChipLabels,
  accountOwnerLabelsMatch,
  accountsHaveMultipleBanks,
  accountsHaveMultipleOwners,
  sortAccountsByBankThenName,
} from "@/lib/captain/accounts/accounts-owner-groups-shared";
import {
  ACCOUNTS_ILLIQUID_HREF,
  ACCOUNTS_LIST_VIEW_DEFAULT,
  ACCOUNTS_OPEN_CREATE_EVENT,
  ACCOUNTS_ROWS_REFRESH_EVENT,
  type AccountsSurfaceView,
  accountsRowsForSurface,
  ILLIQUID_HELP_HREF,
  readAccountsListView,
  resolveAccountsListView,
  subscribeAccountsListView,
  writeAccountsListView,
} from "@/lib/captain/accounts/accounts-page-shared";
import type { AccountsReportPdfLabels } from "@/lib/captain/accounts/accounts-report-pdf";
import { loadAccountsReportPdf } from "@/lib/captain/accounts/accounts-report-pdf-lazy";
import {
  ACCOUNT_TYPE_VALUES,
  type AccountSettingsRow,
  accountListEventsCount,
} from "@/lib/captain/accounts/accounts-settings-shared";
import {
  accountMatchesAccountsSlice,
  accountsDeepLinkAccountId,
  accountsHrefWithoutDeepLink,
  accountsHrefWithoutSlice,
  bridgeDesignatedPortemonnaiePresent,
} from "@/lib/captain/accounts/accounts-slice-shared";
import { illiquidInventoryStripStats } from "@/lib/captain/accounts/illiquid-net-shared";
import { isIlliquidAccountType } from "@/lib/captain/accounts/illiquid-shared";
import {
  loanListStatementClosing,
  withLoanListValue,
} from "@/lib/captain/accounts/loan-list-shared";
import {
  type BankAisPlatformStatus,
  bankAisRelinkTargetForManualAccount,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  readBankAisStatusFresh,
  readBankAisStatusShared,
} from "@/lib/captain/bank-ais/bank-ais-status-read-shared";
import { dispatchBankAisMap } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import type { BridgeAccountSummaryId } from "@/lib/captain/bridge/bridge-account-card-shared";
import { bridgeNetWorthScopeForFocus } from "@/lib/captain/bridge/family-wealth-shared";
import type { AccountStatementRow } from "@/lib/captain/budget/budget-statement-shared";
import { accountsRowsToCsv, downloadCsv } from "@/lib/captain/core/csv-export";
import { isReceivableAccountType } from "@/lib/captain/receivables/receivable-types-shared";
import { reportPdfToastForResult } from "@/lib/captain/reports/pdf/report-pdf-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

import { toCaptainUiLocale } from "@/lib/i18n/app-request-locale-shared";
import { withBusy, withBusySet } from "@/lib/react/with-busy-shared";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

type AccountsSettingsTableProps = {
  rows: AccountSettingsRow[];
  /** Latest Statement check per account id (when bank import was linked). */
  statementByAccountId?: Record<string, AccountStatementRow>;
  /** Portfolio base for PDF money labels (defaults EUR in exporter). */
  baseCurrency?: string;
  /** Page shell chrome (⋯ lives in header actions). */
  pageChrome: {
    eyebrow?: string;
    title: string;
    description?: string;
  };
  surfaceView?: AccountsSurfaceView;
  illiquidEnabled?: boolean;
  /** Übersicht FX book. The ring uses it for the market leg and the focus sleeves. */
  marketBook?: AccountsNetWorthMarketBook;
  /** Platform AIS flag from the server — empty CTAs must not wait on a client fetch. */
  openBankingConfigured: boolean;
  /** Solo trial / Solo / Family — empty Bank verbinden must not wait on a client fetch. */
  openBankingEntitled: boolean;
  /** SSR AIS snapshot — toolbar gold Bank verbinden must not pop in after fetch. */
  initialAis?: BankAisPlatformStatus | null;
  /** Data-scope household. The eToro hint snooze is per household. */
  householdId: string | null;
  /** Create-list Portemonnaie row. Hidden when the flag is off. */
  portemonnaieEnabled?: boolean;
  /** Ledger write user for this person filter. */
  portemonnaieWriteUserId?: string;
  /** True when that write-user is the signed-in captain. */
  portemonnaieSubjectIsViewer?: boolean;
  /** Übersicht type line. Narrower than the net-worth ring. */
  slice?: BridgeAccountSummaryId | null;
  /**
   * `?account=<id>` from the page (Vermögen „Darlehensbetrag eintragen“,
   * 2026-12-22): that account's overview starts open.
   */
  openAccountId?: string | null;
};

export function AccountsSettingsTable({
  rows: initialRows,
  statementByAccountId = {},
  baseCurrency = "EUR",
  pageChrome,
  surfaceView = "registry",
  illiquidEnabled = false,
  marketBook,
  openBankingConfigured,
  openBankingEntitled,
  initialAis = null,
  householdId,
  portemonnaieEnabled = false,
  portemonnaieWriteUserId = "",
  portemonnaieSubjectIsViewer = true,
  slice = null,
  openAccountId = null,
}: AccountsSettingsTableProps) {
  const copy = useAccountsCopy();
  const router = useRouter();
  const { focus } = useCaptainFocus();
  const wealthScope = bridgeNetWorthScopeForFocus(focus);
  const locale = toCaptainUiLocale(useLocale());
  const formatLocale = useFormatLocale();
  const [rows, setRows] = useState(initialRows);
  const openMerges = useOpenAccountMerges();
  const statementClosingByAccountId = useMemo(() => {
    const out: Record<string, number | null> = {};
    for (const [id, statement] of Object.entries(statementByAccountId)) {
      out[id] = statement.closingBalance;
    }
    return out;
  }, [statementByAccountId]);
  const hiddenDropIds = useMemo(
    () => new Set(accountMergeHiddenDropIds(openMerges.batches)),
    [openMerges.batches],
  );
  const valuedRows = useMemo(
    () =>
      rows
        .filter((row) => !hiddenDropIds.has(row.id))
        .map((row) =>
          withLoanListValue(
            row,
            loanListStatementClosing({
              loanClosingBase: row.loanClosingBase,
              statementClosing: statementClosingByAccountId[row.id],
              nativeCurrency: row.nativeCurrency,
              baseCurrency,
            }),
            { baseCurrency },
          ),
        ),
    [baseCurrency, hiddenDropIds, rows, statementClosingByAccountId],
  );
  const surfaceRows = useMemo(
    () => accountsRowsForSurface(valuedRows, surfaceView),
    [valuedRows, surfaceView],
  );
  const receivableRows = useMemo(
    () => valuedRows.filter((row) => isReceivableAccountType(row.accountType)),
    [valuedRows],
  );
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetMode, setSheetMode] = useState<"create" | "edit">("create");
  const [editingAccount, setEditingAccount] =
    useState<AccountSettingsRow | null>(null);
  /** The overview `?account=` asked for, read once on the server. */
  const [deepLinkRow] = useState(() =>
    openAccountId
      ? (initialRows.find((row) => row.id === openAccountId) ?? null)
      : null,
  );
  const [detailOpen, setDetailOpen] = useState(deepLinkRow != null);
  /** Edit opened from the overview. Zurück reopens it; X still dismisses both. */
  const [editReturnsToDetail, setEditReturnsToDetail] = useState(false);
  const [detailAccount, setDetailAccount] = useState<AccountSettingsRow | null>(
    deepLinkRow,
  );
  const [receivableOpenId, setReceivableOpenId] = useState<string | null>(null);
  const [lentCreateTicket, setLentCreateTicket] = useState(0);
  const applyRows = useCallback((next: AccountSettingsRow[]) => {
    setRows(next);
    setDetailAccount((current) => {
      if (!current) return current;
      return next.find((row) => row.id === current.id) ?? current;
    });
  }, []);
  const refreshAccountsBase = useAccountsRefresh({ onRows: applyRows });
  const [sortKey, setSortKey] = useState<AccountSortKey>(ACCOUNT_SORT_DEFAULT);
  const [sortDesc, setSortDesc] = useState(false);
  const [ringGroup, setRingGroup] = useState<AccountsNetWorthGroup | null>(
    null,
  );
  const [exportingPdf, setExportingPdf] = useState(false);
  const listView = useSyncExternalStore(
    subscribeAccountsListView,
    readAccountsListView,
    () => ACCOUNTS_LIST_VIEW_DEFAULT,
  );
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const { toastCaptainError } = useCaptainErrorToast();
  const [ais, setAis] = useState<BankAisPlatformStatus | null>(initialAis);
  // Page open shares the status read with the other views; after an account
  // change it reads fresh, so a read from before the change is not reused.
  const refreshAis = useCallback((fresh = false) => {
    const read = fresh ? readBankAisStatusFresh : readBankAisStatusShared;
    return read("/api/bank-ais/status")
      .then(setAis)
      .catch(() => {
        /* Keep SSR / last good snapshot — wiping nulls the hub first paint. */
      });
  }, []);
  const refreshAccounts = useCallback(() => {
    void refreshAis(true);
    return refreshAccountsBase();
  }, [refreshAccountsBase, refreshAis]);

  useEffect(() => {
    if (initialAis != null) return;
    void refreshAis();
  }, [initialAis, refreshAis]);

  useEffect(() => {
    const handler = () => {
      void refreshAccounts();
    };
    window.addEventListener(ACCOUNTS_ROWS_REFRESH_EVENT, handler);
    return () =>
      window.removeEventListener(ACCOUNTS_ROWS_REFRESH_EVENT, handler);
  }, [refreshAccounts]);

  const typeLabels = useMemo(() => {
    const map: Record<string, string> = {};
    for (const value of ACCOUNT_TYPE_VALUES) {
      map[value] = copy.accountTypeLabel(value);
    }
    return map;
  }, [copy]);

  const pdfLabels = useMemo((): AccountsReportPdfLabels => {
    const p = copy.pdf;
    return {
      brand: p.brand,
      confidential: p.confidential,
      personalData: p.personalData,
      generatedTemplate: p.generatedTemplate,
      footer: p.footer,
      footerSecondary: p.footerSecondary,
      pageOf: p.pageOf,
      showingOf: p.showingOf,
      truncatedCsvHint: p.truncatedCsvHint,
      refTemplate: p.refTemplate,
      title: p.title,
      heroLabel: p.heroLabel,
      accounts: p.accounts,
      holdings: p.holdings,
      events: p.events,
      cash: p.cash,
      equities: p.equities,
      btc: p.btc,
      compositionTitle: p.compositionTitle,
      detailTitle: p.detailTitle,
      colAccount: copy.table.account,
      colType: copy.table.type,
      colOwner: copy.table.owner,
      colHoldings: copy.table.holdings,
      colEvents: copy.table.events,
      colValue: copy.table.value,
      colCurrency: copy.pdf.colCurrency,
    };
  }, [copy]);

  const exportCsv = useCallback(() => {
    if (surfaceRows.length === 0) {
      toast.error(copy.toast.nothingToExport);
      return;
    }
    const csv = accountsRowsToCsv(surfaceRows, typeLabels);
    downloadCsv(
      `${surfaceView === "illiquid" ? "illiquid" : "accounts"}-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
    );
    toast.success(copy.toast.csvExported, {
      description: copy.toast.csvExportedDescription(surfaceRows.length),
    });
  }, [copy.toast, surfaceRows, surfaceView, typeLabels]);

  const exportPdf = useCallback(async () => {
    if (surfaceRows.length === 0) {
      toast.error(copy.toast.nothingToExport);
      return;
    }
    await withBusy(setExportingPdf, async () => {
      try {
        const { exportAccountsReportPdf } = await loadAccountsReportPdf();
        const result = await exportAccountsReportPdf({
          rows: surfaceRows,
          typeLabels,
          locale,
          baseCurrency,
          labels: pdfLabels,
        });
        const toastMsg = reportPdfToastForResult(result, {
          nothingToExport: copy.toast.nothingToExport,
          pdfDownloaded: copy.toast.pdfDownloaded,
          pdfFailed: copy.toast.pdfFailed,
        });
        if (toastMsg.type === "success") toast.success(toastMsg.message);
        else toast.error(toastMsg.message);
      } catch {
        toast.error(copy.toast.pdfFailed);
      }
    });
  }, [baseCurrency, copy.toast, locale, pdfLabels, surfaceRows, typeLabels]);

  function openCreateSheet() {
    setSheetMode("create");
    setEditingAccount(null);
    setSheetOpen(true);
  }

  /**
   * `?account=<id>` opened that overview from the start (see `useState`
   * above); once shown, the address drops it so a reload stays put.
   */
  useEffect(() => {
    if (!accountsDeepLinkAccountId(window.location.search)) return;
    window.history.replaceState(
      null,
      "",
      accountsHrefWithoutDeepLink(
        window.location.pathname,
        window.location.search,
      ),
    );
  }, []);

  useEffect(() => {
    const handler = () => {
      setSheetMode("create");
      setEditingAccount(null);
      setSheetOpen(true);
    };
    window.addEventListener(ACCOUNTS_OPEN_CREATE_EVENT, handler);
    return () =>
      window.removeEventListener(ACCOUNTS_OPEN_CREATE_EVENT, handler);
  }, []);

  function openEditSheet(row: AccountSettingsRow) {
    setSheetMode("edit");
    setEditingAccount(row);
    setSheetOpen(true);
  }

  function openDetailSheet(row: AccountSettingsRow) {
    setDetailAccount(row);
    setDetailOpen(true);
  }

  function openRegistryRow(row: AccountSettingsRow) {
    if (isReceivableAccountType(row.accountType)) {
      setReceivableOpenId(row.id);
      return;
    }
    openDetailSheet(row);
  }

  function revertOwnerLabel(accountId: string, previousLabel: string | null) {
    setRows((prev) =>
      prev.map((row) =>
        row.id === accountId ? { ...row, ownerLabel: previousLabel } : row,
      ),
    );
  }

  async function moveToOwner(accountId: string, ownerLabel: string | null) {
    const current = rows.find((row) => row.id === accountId);
    if (!current) return;
    if (accountOwnerLabelsMatch(current.ownerLabel, ownerLabel)) return;
    const previousLabel = current.ownerLabel ?? null;
    setRows((prev) =>
      prev.map((row) => (row.id === accountId ? { ...row, ownerLabel } : row)),
    );
    await withBusySet(setSavingIds, accountId, async () => {
      try {
        const data = await captainFetchJson<{ account?: AccountSettingsRow }>(
          withHouseholdPersonQuery(`/api/settings/accounts/${accountId}`),
          {
            method: "PATCH",
            body: JSON.stringify({ ownerLabel }),
          },
        );
        const moved = data.account;
        if (!moved) {
          revertOwnerLabel(accountId, previousLabel);
          toast.error(copy.table.ownerMoveFailed);
          return;
        }
        setRows((prev) =>
          prev.map((row) => (row.id === accountId ? moved : row)),
        );
        toast.success(copy.table.ownerMoved);
      } catch (err) {
        revertOwnerLabel(accountId, previousLabel);
        toastCaptainError(copy.table.ownerMoveFailed, err);
      }
    });
  }

  const loanById = useMemo(
    () => new Map(rows.map((row) => [row.id, row])),
    [rows],
  );
  const stats = useMemo(() => computeAccountsStats(surfaceRows), [surfaceRows]);
  const illiquidStripStats = useMemo(
    () =>
      illiquidInventoryStripStats({
        rows: surfaceRows,
        loanRows: rows,
        moduleEnabled: illiquidEnabled,
        baseCurrency,
        statementClosingByAccountId,
      }),
    [
      baseCurrency,
      illiquidEnabled,
      rows,
      statementClosingByAccountId,
      surfaceRows,
    ],
  );
  const relinkByAccountId = useMemo(() => {
    const connections = ais?.connections ?? [];
    const map = new Map<string, string>();
    if (connections.length === 0) return map;
    for (const row of rows) {
      const target = bankAisRelinkTargetForManualAccount({
        account: row,
        connections,
      });
      if (target?.mode) map.set(row.id, target.connectionId);
    }
    return map;
  }, [ais?.connections, rows]);
  const onRelink = useCallback(
    (row: AccountSettingsRow, connectionId: string) => {
      dispatchBankAisMap({
        connectionId,
        preferredAccountId: row.id,
        returnTo: "accounts",
      });
    },
    [],
  );
  const canGroupByOwner = accountsHaveMultipleOwners(surfaceRows);
  const canGroupByBank =
    surfaceView !== "illiquid" && accountsHaveMultipleBanks(surfaceRows);
  const layoutView = resolveAccountsListView(listView, {
    canGroupByOwner,
    canGroupByBank,
  });
  const ownerChips = useMemo(
    () => accountOwnerChipLabels(rows, formatLocale),
    [formatLocale, rows],
  );
  const groupByOwner = layoutView === "owner";
  const groupByBank = layoutView === "bank";
  const ringIncludedIds = useMemo(() => {
    return new Set(
      illiquidInventoryStripStats({
        rows: valuedRows,
        moduleEnabled: illiquidEnabled,
        baseCurrency,
        statementClosingByAccountId,
      }).includedIds,
    );
  }, [baseCurrency, illiquidEnabled, statementClosingByAccountId, valuedRows]);
  const ringRowsForGroup = useCallback(
    (group: AccountsNetWorthGroup | null) =>
      filterAccountsByRingGroup(
        group === "receivables" ? valuedRows : surfaceRows,
        group,
        {
          scope: wealthScope,
          marks: marketBook?.marks,
          includedIds: ringIncludedIds,
        },
      ),
    [marketBook?.marks, ringIncludedIds, surfaceRows, valuedRows, wealthScope],
  );
  const ringGroupLive =
    surfaceView === "registry" &&
    ringGroup != null &&
    ringGroup !== "illiquid" &&
    ringRowsForGroup(ringGroup).length > 0
      ? ringGroup
      : null;
  const designatedPortemonnaie = useMemo(
    () => bridgeDesignatedPortemonnaiePresent(surfaceRows),
    [surfaceRows],
  );
  const sliceRows = useMemo(() => {
    if (!slice) return null;
    return surfaceRows.filter((row) =>
      accountMatchesAccountsSlice(row, slice, { designatedPortemonnaie }),
    );
  }, [designatedPortemonnaie, slice, surfaceRows]);
  const tableRows =
    sliceRows ??
    (surfaceView === "registry"
      ? ringRowsForGroup(ringGroupLive)
      : surfaceRows);
  const clearSlice = () => {
    router.replace(accountsHrefWithoutSlice(window.location.search));
  };
  const openRingGroup = (group: AccountsNetWorthGroup) => {
    if (group === "illiquid") {
      router.push(withHouseholdPersonQuery(ACCOUNTS_ILLIQUID_HREF));
      return;
    }
    if (slice) clearSlice();
    setRingGroup(toggleRingGroup(slice ? null : ringGroupLive, group));
  };
  const showViewToggle = canGroupByOwner || canGroupByBank;
  const showTableStack = !(
    surfaceView === "registry" &&
    ((!slice && ringGroupLive === "receivables") || surfaceRows.length === 0)
  );
  const sliceFilter =
    slice && sliceRows ? (
      <AccountsSliceFilter
        slice={slice}
        count={sliceRows.length}
        onClear={clearSlice}
      />
    ) : null;

  const sortedRows = useMemo(() => {
    if (sortKey === "bankThenName") {
      return sortAccountsByBankThenName(tableRows, formatLocale);
    }
    const copy = [...tableRows];
    copy.sort((a, b) => {
      const dir = sortDesc ? -1 : 1;
      switch (sortKey) {
        case "accountType": {
          const byType = a.accountType.localeCompare(
            b.accountType,
            formatLocale,
          );
          if (byType !== 0) return dir * byType;
          return (
            dir *
            a.name.localeCompare(b.name, formatLocale, {
              sensitivity: "base",
            })
          );
        }
        case "ownerLabel":
          return (
            dir *
            (a.ownerLabel ?? "").localeCompare(
              b.ownerLabel ?? "",
              formatLocale,
              { sensitivity: "base" },
            )
          );
        case "transactionCount":
          return dir * (accountListEventsCount(a) - accountListEventsCount(b));
        case "totalValue":
          if (surfaceView === "illiquid") {
            const aValue = a.yourValue;
            const bValue = b.yourValue;
            if (aValue == null && bValue == null) return 0;
            if (aValue == null) return 1;
            if (bValue == null) return -1;
            return dir * (aValue - bValue);
          }
          return dir * (a.totalValue - b.totalValue);
        case "valueAsOf": {
          const aDate = a.valueAsOf ?? "";
          const bDate = b.valueAsOf ?? "";
          if (!aDate && !bDate) return 0;
          if (!aDate) return 1;
          if (!bDate) return -1;
          return dir * aDate.localeCompare(bDate);
        }
        case "includeInTotal":
          return (
            dir *
            (Number(a.includeInTotal === true) -
              Number(b.includeInTotal === true))
          );
        default:
          return (
            dir *
            a.name.localeCompare(b.name, formatLocale, {
              sensitivity: "base",
            })
          );
      }
    });
    return copy;
  }, [formatLocale, tableRows, surfaceView, sortKey, sortDesc]);

  function toggleSort(key: AccountSortKey) {
    if (sortKey === key) {
      const defaultDesc = ACCOUNT_SORT_DEFAULT_DESC.includes(key);
      if (sortDesc !== defaultDesc) {
        // 3rd click returns to the default bank-then-name order.
        setSortKey(ACCOUNT_SORT_DEFAULT);
        setSortDesc(false);
        return;
      }
    }
    toggleTableSort(
      key,
      sortKey,
      sortDesc,
      setSortKey,
      setSortDesc,
      ACCOUNT_SORT_DEFAULT_DESC,
    );
  }

  return (
    <CaptainPageShell
      className={
        surfaceView === "illiquid" ? "sachwerte-page" : "accounts-page"
      }
      eyebrow={pageChrome.eyebrow}
      title={pageChrome.title}
      titleBadge={
        <Suspense fallback={null}>
          <HouseholdPersonFilterChip />
        </Suspense>
      }
      description={pageChrome.description}
      wide
      compact
      showDescription={surfaceRows.length > 0}
      meta={
        surfaceView === "illiquid" ? undefined : (
          <BankAisAccountsWhisper onSynced={refreshAccounts} />
        )
      }
      actions={
        <AccountsPageToolbar
          exportingPdf={exportingPdf}
          exportEnabled={surfaceRows.length > 0}
          onExportPdf={() => void exportPdf()}
          onExportCsv={exportCsv}
          illiquidMode={surfaceView === "illiquid"}
          initialAis={initialAis}
        />
      }
    >
      <div className="accounts-page-calm fleet-stagger">
        {surfaceView === "illiquid" ? null : (
          <AccountsPageNotices
            rows={rows}
            connections={ais?.connections ?? []}
            householdId={householdId}
            onOpenAccount={(accountId) => {
              const row = rows.find((item) => item.id === accountId);
              if (row) openDetailSheet(row);
            }}
            onSynced={refreshAccounts}
          />
        )}
        {surfaceView === "illiquid" &&
        !illiquidEnabled &&
        surfaceRows.length > 0 ? (
          <p className="captain-type-meta text-muted-foreground">
            {copy.illiquid.moduleOffBanner}
          </p>
        ) : null}
        {surfaceRows.length === 0 && receivableRows.length === 0 ? (
          surfaceView === "illiquid" ? (
            <>
              {sliceFilter}
              <IlliquidEmptyState
                onAddAsset={openCreateSheet}
                moduleEnabled={illiquidEnabled}
              />
            </>
          ) : (
            <>
              {sliceFilter}
              <AccountsNetWorthBand
                rows={valuedRows}
                activeGroup={null}
                onToggleGroup={openRingGroup}
                baseCurrency={baseCurrency}
                moduleEnabled={illiquidEnabled}
                statementClosingByAccountId={statementClosingByAccountId}
                scope={wealthScope}
                marketBook={marketBook}
              />
              <AccountsEmptyState
                onAddAccount={openCreateSheet}
                openBankingConfigured={openBankingConfigured}
                openBankingEntitled={openBankingEntitled}
              />
              <ReceivablesSurface
                rows={receivableRows}
                baseCurrency={baseCurrency}
                active={false}
                createTicket={lentCreateTicket}
                ownerChips={ownerChips}
              />
            </>
          )
        ) : (
          <div className="accounts-chapter">
            {surfaceView === "illiquid" ? (
              <IlliquidInventoryStrip
                stats={illiquidStripStats}
                baseCurrency={baseCurrency}
              />
            ) : (
              <AccountsNetWorthBand
                rows={valuedRows}
                activeGroup={slice ? null : ringGroupLive}
                onToggleGroup={openRingGroup}
                baseCurrency={baseCurrency}
                moduleEnabled={illiquidEnabled}
                statementClosingByAccountId={statementClosingByAccountId}
                scope={wealthScope}
                marketBook={marketBook}
                inventory={{
                  accounts: stats.accounts,
                  positions: stats.positions,
                  sourceSplit: stats.sourceSplit,
                }}
              />
            )}
            {!showTableStack ? sliceFilter : null}
            {surfaceView === "registry" ? (
              <ReceivablesSurface
                rows={receivableRows}
                baseCurrency={baseCurrency}
                active={!slice && ringGroupLive === "receivables"}
                createTicket={lentCreateTicket}
                openId={receivableOpenId}
                onOpenIdClear={() => setReceivableOpenId(null)}
                ownerChips={ownerChips}
              />
            ) : null}
            {!showTableStack ? null : (
              <div className="accounts-toolbar-table-stack">
                <AccountsTableUtilityBar
                  showViewToggle={showViewToggle}
                  layoutView={layoutView}
                  onChangeView={writeAccountsListView}
                  viewAria={copy.toolbar.viewAria}
                  viewList={copy.toolbar.viewList}
                  viewByOwner={copy.toolbar.viewByOwner}
                  viewByBank={copy.toolbar.viewByBank}
                  canGroupByOwner={canGroupByOwner}
                  canGroupByBank={canGroupByBank}
                  sliceFilter={sliceFilter}
                />
                <AccountsMobileCards
                  rows={tableRows}
                  statementByAccountId={statementByAccountId}
                  savingIds={savingIds}
                  onView={
                    surfaceView === "illiquid" ? openEditSheet : openRegistryRow
                  }
                  relinkByAccountId={relinkByAccountId}
                  onRelink={onRelink}
                  baseCurrency={baseCurrency}
                  groupByOwner={groupByOwner}
                  groupByBank={groupByBank}
                  onMoveToOwner={moveToOwner}
                  loanById={loanById}
                  illiquidLayout={surfaceView === "illiquid"}
                  illiquidModuleEnabled={illiquidEnabled}
                  onOpenLinkedLoan={openDetailSheet}
                />

                <AccountsDesktopTable
                  rows={sortedRows}
                  statementByAccountId={statementByAccountId}
                  sortKey={sortKey}
                  sortDesc={sortDesc}
                  onToggleSort={toggleSort}
                  savingIds={savingIds}
                  onView={
                    surfaceView === "illiquid" ? openEditSheet : openRegistryRow
                  }
                  relinkByAccountId={relinkByAccountId}
                  onRelink={onRelink}
                  baseCurrency={baseCurrency}
                  groupByOwner={groupByOwner}
                  groupByBank={groupByBank}
                  onMoveToOwner={moveToOwner}
                  loanById={loanById}
                  hideEvents={surfaceView === "illiquid"}
                  nameColumnLabel={
                    surfaceView === "illiquid"
                      ? copy.illiquid.tableName
                      : undefined
                  }
                  illiquidLayout={surfaceView === "illiquid"}
                  illiquidModuleEnabled={illiquidEnabled}
                  onOpenLinkedLoan={openDetailSheet}
                />
              </div>
            )}
          </div>
        )}

        {surfaceView === "illiquid" ? (
          <div className="border-t border-border/20 pt-1">
            <CaptainHelpTopicLink
              href={ILLIQUID_HELP_HREF}
              label={copy.illiquid.help}
              ariaLabel={copy.illiquid.helpAria}
            />
          </div>
        ) : (
          <AccountsIntegrationsFooter />
        )}

        <AccountDetailSheet
          open={detailOpen}
          account={
            detailAccount
              ? withLoanListValue(
                  detailAccount,
                  loanListStatementClosing({
                    loanClosingBase: detailAccount.loanClosingBase,
                    statementClosing:
                      statementClosingByAccountId[detailAccount.id],
                    nativeCurrency: detailAccount.nativeCurrency,
                    baseCurrency,
                  }),
                  { baseCurrency },
                )
              : null
          }
          initialAis={ais ?? initialAis}
          portfolioBase={baseCurrency}
          statement={
            detailAccount
              ? (statementByAccountId[detailAccount.id] ?? null)
              : null
          }
          onOpenChange={setDetailOpen}
          loanById={loanById}
          onOpenAccount={openDetailSheet}
          onEdit={(account) => {
            setEditReturnsToDetail(true);
            setDetailOpen(false);
            openEditSheet(account);
          }}
          onAccountsChanged={() => {
            void refreshAccounts();
          }}
          siblingAccounts={valuedRows}
          openMerges={openMerges.batches}
          onOpenMergesChanged={() => {
            void openMerges.reload();
          }}
          onAccountUpdated={(account) => {
            setRows((prev) =>
              prev.map((row) => (row.id === account.id ? account : row)),
            );
            setDetailAccount(account);
            void refreshAccounts();
          }}
        />

        <AccountFormSheet
          key={
            sheetOpen ? `${sheetMode}-${editingAccount?.id ?? "new"}` : "closed"
          }
          open={sheetOpen}
          mode={sheetMode}
          account={editingAccount}
          portfolioBase={baseCurrency}
          defaultAccountType={surfaceView === "illiquid" ? "home" : undefined}
          illiquidSurface={
            sheetMode === "create"
              ? surfaceView === "illiquid"
              : isIlliquidAccountType(editingAccount?.accountType)
          }
          loanOptions={rows}
          existingAccounts={rows}
          showPortemonnaie={portemonnaieEnabled}
          portemonnaieTaken={eurPortemonnaieSlotTaken(
            rows,
            portemonnaieWriteUserId,
          )}
          portemonnaieSubjectIsViewer={portemonnaieSubjectIsViewer}
          onOpenChange={(open) => {
            setSheetOpen(open);
            if (!open) setEditReturnsToDetail(false);
          }}
          onBack={
            sheetMode === "edit" && editReturnsToDetail
              ? () => {
                  setEditReturnsToDetail(false);
                  setSheetOpen(false);
                  setDetailOpen(true);
                }
              : undefined
          }
          onOpenLent={() => {
            setSheetOpen(false);
            setLentCreateTicket((ticket) => ticket + 1);
          }}
          onCreated={(account) => {
            setRows((prev) => [...prev, account]);
            void refreshAccounts();
          }}
          onUpdated={(account) => {
            setRows((prev) =>
              prev.map((row) => (row.id === account.id ? account : row)),
            );
            void refreshAccounts();
          }}
          onDeleted={(accountId) => {
            setRows((prev) => prev.filter((row) => row.id !== accountId));
            void refreshAccounts();
          }}
        />
      </div>
    </CaptainPageShell>
  );
}
