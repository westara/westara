"use client";

import { useDraggable, useDroppable } from "@dnd-kit/core";
import {
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useMemo,
} from "react";

import { AccountAisRelinkButton } from "@/components/captain/accounts/account-ais-relink-button";
import {
  AccountListValue,
  formatIlliquidOwnerGroupAmount,
} from "@/components/captain/accounts/account-list-value";
import { AccountTypeMark } from "@/components/captain/accounts/account-type-mark";
import { AccountTypeStatusCell } from "@/components/captain/accounts/account-type-status-cell";
import { accountsOwnerDragData } from "@/components/captain/accounts/accounts-owner-dnd";
import { CaptainInfoTip } from "@/components/captain/captain-info-tip";
import { TableSortHead } from "@/components/captain/table-sort-head";
import {
  FormattedAmount,
  FormattedDate,
} from "@/components/ui/formatted-amount";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAccountDisplayName } from "@/hooks/use-account-display-name";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useStatementGapCopy } from "@/hooks/use-statement-gap-copy";
import { accountListNativeCurrencyCue } from "@/lib/captain/accounts/account-currency-shared";
import {
  accountListTitleName,
  accountOwnerDragId,
  accountOwnerDroppableId,
  accountOwnerGroupKey,
  groupAccountsByBank,
  groupAccountsByOwner,
} from "@/lib/captain/accounts/accounts-owner-groups-shared";
import {
  accountListBankDetailsLine,
  accountListLast4Meta,
} from "@/lib/captain/accounts/accounts-picker-client-shared";
import {
  type AccountSettingsRow,
  accountListEventsCount,
  accountListIsPortemonnaie,
  isCardAccount,
  isCashOnHandAccount,
} from "@/lib/captain/accounts/accounts-settings-shared";
import {
  accountListSourceLine,
  accountsListHasMixedSources,
} from "@/lib/captain/accounts/accounts-source-shared";
import {
  ACCOUNT_ROW_INTERACTIVE_SELECTOR,
  ACCOUNTS_ROW_BASE_CLASS,
  ACCOUNTS_TABLE_SHELL_CLASS,
} from "@/lib/captain/accounts/accounts-ui-shared";
import { linkedLoanIdsHeldForMissingHomeFx } from "@/lib/captain/accounts/illiquid-net-shared";
import {
  type AccountStatementRow,
  buildAccountStatementGapLine,
} from "@/lib/captain/budget/budget-statement-shared";
import { formatDate, formatMoney } from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import { numberFormatLocale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

function accountsDesktopColumnCount({
  illiquidLayout,
  groupByOwner,
  hideEvents,
}: {
  illiquidLayout: boolean;
  groupByOwner: boolean;
  hideEvents: boolean;
}): number {
  let count = 2;
  if (!illiquidLayout) count += 1;
  if (!groupByOwner) count += 1;
  if (!hideEvents) count += 1;
  if (illiquidLayout) count += 2;
  return count;
}

/** List is triage: name · type · owner · events · value. */
export type AccountSortKey =
  | "bankThenName"
  | "name"
  | "accountType"
  | "ownerLabel"
  | "transactionCount"
  | "totalValue"
  | "valueAsOf"
  | "includeInTotal";

export const ACCOUNT_SORT_DEFAULT: AccountSortKey = "bankThenName";

export const ACCOUNT_SORT_DEFAULT_DESC: readonly AccountSortKey[] = [
  "transactionCount",
  "totalValue",
  "valueAsOf",
  "includeInTotal",
];

type AccountsDesktopTableProps = {
  rows: AccountSettingsRow[];
  statementByAccountId?: Record<string, AccountStatementRow>;
  sortKey: AccountSortKey;
  sortDesc: boolean;
  onToggleSort: (key: AccountSortKey) => void;
  savingIds: ReadonlySet<string>;
  onView: (row: AccountSettingsRow) => void;
  relinkByAccountId?: ReadonlyMap<string, string>;
  onRelink?: (row: AccountSettingsRow, connectionId: string) => void;
  /** Portfolio reporting currency for the gold value column. */
  baseCurrency?: string;
  /** Section the list by Inhaber. Hides the owner column. */
  groupByOwner?: boolean;
  /** Section the list by bank. Keeps the owner column. Not droppable. */
  groupByBank?: boolean;
  keepOwnerKeys?: readonly string[];
  onMoveToOwner?: (accountId: string, ownerLabel: string | null) => void;
  loanById?: ReadonlyMap<string, AccountSettingsRow>;
  hideEvents?: boolean;
  nameColumnLabel?: string;
  /** Illiquid list: type lives under the name; gold value only if included. */
  illiquidLayout?: boolean;
  illiquidModuleEnabled?: boolean;
  onOpenLinkedLoan?: (loan: AccountSettingsRow) => void;
};

export function AccountsDesktopTable({
  rows,
  statementByAccountId = {},
  sortKey,
  sortDesc,
  onToggleSort,
  savingIds,
  onView,
  relinkByAccountId,
  onRelink,
  baseCurrency = DEFAULT_PORTFOLIO_BASE,
  groupByOwner = false,
  groupByBank = false,
  keepOwnerKeys,
  loanById,
  hideEvents = false,
  nameColumnLabel,
  illiquidLayout = false,
  illiquidModuleEnabled = true,
  onOpenLinkedLoan,
}: AccountsDesktopTableProps) {
  const copy = useAccountsCopy();
  const gapCopy = useStatementGapCopy();
  const formatLocale = useFormatLocale();
  const mixedSources = accountsListHasMixedSources(rows);
  const loans = useMemo(
    () => loanById ?? new Map(rows.map((row) => [row.id, row])),
    [loanById, rows],
  );
  const statementClosingByAccountId = Object.fromEntries(
    Object.entries(statementByAccountId).map(([id, statement]) => [
      id,
      statement.closingBalance,
    ]),
  );
  const fxHeldLoanIds = useMemo(
    () =>
      linkedLoanIdsHeldForMissingHomeFx({
        rows,
        loanRows: [...loans.values()],
        moduleEnabled: illiquidModuleEnabled,
        baseCurrency,
        statementClosingByAccountId,
      }),
    [
      baseCurrency,
      illiquidModuleEnabled,
      loans,
      rows,
      statementClosingByAccountId,
    ],
  );
  const ownerGroups = groupByOwner
    ? groupAccountsByOwner(rows, {
        locale: formatLocale,
        keepKeys: keepOwnerKeys,
      })
    : null;
  const bankGroups =
    groupByBank && !groupByOwner
      ? groupAccountsByBank(rows, { locale: formatLocale })
      : null;
  const columnCount = accountsDesktopColumnCount({
    illiquidLayout,
    groupByOwner,
    hideEvents,
  });

  function statementGapLine(row: AccountSettingsRow): string | null {
    const statement = statementByAccountId[row.id];
    if (!statement) return null;
    return buildAccountStatementGapLine(statement, formatLocale, gapCopy, {
      asOfDate: row.cashOpeningAsOf,
      updatedAt: row.cashOpeningUpdatedAt,
    });
  }

  function shouldIgnoreAccountRowNavigation(target: EventTarget | null) {
    return (
      target instanceof HTMLElement &&
      Boolean(target.closest(ACCOUNT_ROW_INTERACTIVE_SELECTOR))
    );
  }

  function handleAccountRowClick(
    row: AccountSettingsRow,
    event: React.MouseEvent<HTMLTableRowElement>,
  ) {
    if (shouldIgnoreAccountRowNavigation(event.target)) return;
    onView(row);
  }

  function handleAccountRowKeyDown(
    row: AccountSettingsRow,
    event: React.KeyboardEvent<HTMLTableRowElement>,
  ) {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (shouldIgnoreAccountRowNavigation(event.target)) return;
    event.preventDefault();
    onView(row);
  }

  const table = (
    <div className={ACCOUNTS_TABLE_SHELL_CLASS}>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableSortHead
              label={nameColumnLabel ?? copy.table.account}
              active={sortKey === "name"}
              desc={sortDesc}
              onClick={() => onToggleSort("name")}
            />
            {illiquidLayout ? null : (
              <TableSortHead
                label={copy.table.type}
                active={sortKey === "accountType"}
                desc={sortDesc}
                onClick={() => onToggleSort("accountType")}
              />
            )}
            {groupByOwner ? null : (
              <TableSortHead
                label={copy.table.owner}
                active={sortKey === "ownerLabel"}
                desc={sortDesc}
                onClick={() => onToggleSort("ownerLabel")}
              />
            )}
            {hideEvents ? null : (
              <TableSortHead
                label={copy.table.events}
                active={sortKey === "transactionCount"}
                desc={sortDesc}
                align="right"
                className="w-16"
                onClick={() => onToggleSort("transactionCount")}
              />
            )}
            {illiquidLayout ? (
              <TableSortHead
                label={copy.table.included}
                active={sortKey === "includeInTotal"}
                desc={sortDesc}
                onClick={() => onToggleSort("includeInTotal")}
              />
            ) : null}
            <TableSortHead
              label={
                illiquidLayout ? copy.form.fields.yourValue : copy.table.value
              }
              active={sortKey === "totalValue"}
              desc={sortDesc}
              align="right"
              onClick={() => onToggleSort("totalValue")}
            />
            {illiquidLayout ? (
              <TableSortHead
                label={copy.table.asOf}
                active={sortKey === "valueAsOf"}
                desc={sortDesc}
                onClick={() => onToggleSort("valueAsOf")}
              />
            ) : null}
          </TableRow>
        </TableHeader>
        {ownerGroups ? (
          ownerGroups.map((group, groupIndex) => {
            const title = group.label ?? copy.table.ownerUnassigned;
            const amount = illiquidLayout
              ? formatIlliquidOwnerGroupAmount(
                  group.rows,
                  loans,
                  statementClosingByAccountId,
                  baseCurrency,
                  formatLocale,
                  illiquidModuleEnabled,
                )
              : formatMoney(group.totalValue, baseCurrency, true, formatLocale);
            return (
              <OwnerGroupBody
                key={group.key || "unassigned"}
                ownerKey={group.key}
                title={title}
                count={group.rows.length}
                amount={amount}
                spaced={groupIndex > 0}
                ariaLabel={copy.table.ownerGroupAria(
                  title,
                  group.rows.length,
                  amount,
                )}
                columnCount={columnCount}
                trailingEmptyCells={illiquidLayout ? 1 : 0}
                countLabel={
                  illiquidLayout
                    ? copy.illiquid.ownerGroupCount(group.rows.length)
                    : undefined
                }
              >
                {group.rows.map((row) => (
                  <AccountDesktopDraggableRow
                    key={row.id}
                    row={row}
                    hideOwner
                    mixedSources={mixedSources}
                    statementGapLine={statementGapLine(row)}
                    isSaving={savingIds.has(row.id)}
                    formatLocale={formatLocale}
                    baseCurrency={baseCurrency}
                    onRowClick={handleAccountRowClick}
                    onRowKeyDown={handleAccountRowKeyDown}
                    relinkConnectionId={relinkByAccountId?.get(row.id) ?? null}
                    onRelink={onRelink}
                    loanById={loans}
                    statementClosingByAccountId={statementClosingByAccountId}
                    hideEvents={hideEvents}
                    onOpenLinkedLoan={onOpenLinkedLoan ?? onView}
                    illiquidLayout={illiquidLayout}
                    linkedHomeFxMissing={fxHeldLoanIds.has(row.id)}
                  />
                ))}
                {group.rows.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell
                      colSpan={columnCount}
                      className="h-10 border-0 p-0"
                      aria-hidden
                    />
                  </TableRow>
                ) : null}
              </OwnerGroupBody>
            );
          })
        ) : bankGroups ? (
          bankGroups.map((group, groupIndex) => {
            const title = group.label ?? copy.table.bankUnassigned;
            const amount = formatMoney(
              group.totalValue,
              baseCurrency,
              true,
              formatLocale,
            );
            return (
              <BankGroupBody
                key={group.key || "unassigned"}
                title={title}
                count={group.rows.length}
                amount={amount}
                spaced={groupIndex > 0}
                ariaLabel={copy.table.ownerGroupAria(
                  title,
                  group.rows.length,
                  amount,
                )}
                columnCount={columnCount}
              >
                {group.rows.map((row) => (
                  <AccountDesktopDataRow
                    key={row.id}
                    row={row}
                    hideOwner={false}
                    mixedSources={mixedSources}
                    statementGapLine={statementGapLine(row)}
                    isSaving={savingIds.has(row.id)}
                    formatLocale={formatLocale}
                    baseCurrency={baseCurrency}
                    onRowClick={handleAccountRowClick}
                    onRowKeyDown={handleAccountRowKeyDown}
                    relinkConnectionId={relinkByAccountId?.get(row.id) ?? null}
                    onRelink={onRelink}
                    loanById={loans}
                    statementClosingByAccountId={statementClosingByAccountId}
                    hideEvents={hideEvents}
                    onOpenLinkedLoan={onOpenLinkedLoan ?? onView}
                    illiquidLayout={illiquidLayout}
                    linkedHomeFxMissing={fxHeldLoanIds.has(row.id)}
                  />
                ))}
              </BankGroupBody>
            );
          })
        ) : (
          <TableBody>
            {rows.map((row) => (
              <AccountDesktopDataRow
                key={row.id}
                row={row}
                hideOwner={false}
                mixedSources={mixedSources}
                statementGapLine={statementGapLine(row)}
                isSaving={savingIds.has(row.id)}
                formatLocale={formatLocale}
                baseCurrency={baseCurrency}
                onRowClick={handleAccountRowClick}
                onRowKeyDown={handleAccountRowKeyDown}
                relinkConnectionId={relinkByAccountId?.get(row.id) ?? null}
                onRelink={onRelink}
                loanById={loans}
                statementClosingByAccountId={statementClosingByAccountId}
                hideEvents={hideEvents}
                onOpenLinkedLoan={onOpenLinkedLoan ?? onView}
                illiquidLayout={illiquidLayout}
                linkedHomeFxMissing={fxHeldLoanIds.has(row.id)}
              />
            ))}
          </TableBody>
        )}
      </Table>
    </div>
  );

  return table;
}

function BankGroupBody({
  title,
  count,
  amount,
  spaced = false,
  ariaLabel,
  columnCount,
  children,
}: {
  title: string;
  count: number;
  amount: string;
  spaced?: boolean;
  ariaLabel: string;
  columnCount: number;
  children: ReactNode;
}) {
  const copy = useAccountsCopy();
  return (
    <TableBody>
      {spaced ? (
        <TableRow className="border-0 hover:bg-transparent" aria-hidden>
          <TableCell colSpan={columnCount} className="h-6 border-0 p-0" />
        </TableRow>
      ) : null}
      <TableRow
        className="accounts-bank-group-row border-b border-border/30 hover:bg-transparent"
        aria-label={ariaLabel}
      >
        <TableCell colSpan={Math.max(columnCount - 1, 1)} className="py-2.5">
          <h2 className="min-w-0 truncate text-base font-medium leading-tight tracking-tight text-foreground sm:text-sm">
            {title}
            <span className="captain-type-meta font-normal text-muted-foreground">
              {" "}
              · {copy.table.ownerGroupCount(count)}
            </span>
          </h2>
        </TableCell>
        <TableCell className="py-2.5 text-right font-mono text-sm font-normal tabular-nums text-muted-foreground">
          {amount === "—" ? amount : <FormattedAmount text={amount} />}
        </TableCell>
      </TableRow>
      {children}
    </TableBody>
  );
}

function OwnerGroupBody({
  ownerKey,
  title,
  count,
  amount,
  spaced = false,
  ariaLabel,
  columnCount,
  trailingEmptyCells = 0,
  countLabel,
  children,
}: {
  ownerKey: string;
  title: string;
  count: number;
  amount: string;
  spaced?: boolean;
  ariaLabel: string;
  columnCount: number;
  trailingEmptyCells?: number;
  countLabel?: string;
  children: ReactNode;
}) {
  const copy = useAccountsCopy();
  const { setNodeRef, isOver } = useDroppable({
    id: accountOwnerDroppableId(ownerKey, "d"),
  });
  return (
    <TableBody ref={setNodeRef} className={cn(isOver && "bg-muted/40")}>
      {spaced ? (
        <TableRow className="border-0 hover:bg-transparent" aria-hidden>
          <TableCell colSpan={columnCount} className="h-6 border-0 p-0" />
        </TableRow>
      ) : null}
      <TableRow
        className="accounts-group-row border-b border-border/30 hover:bg-transparent"
        aria-label={ariaLabel}
      >
        <TableCell
          colSpan={Math.max(columnCount - 1 - trailingEmptyCells, 1)}
          className="py-2.5"
        >
          <h2
            className={cn(
              "min-w-0 truncate text-base font-medium leading-tight tracking-tight sm:text-sm",
              ownerKey ? "text-[var(--captain-gold-dim)]" : "text-foreground",
            )}
          >
            {title}
            <span className="captain-type-meta font-normal text-muted-foreground">
              {" "}
              · {countLabel ?? copy.table.ownerGroupCount(count)}
            </span>
          </h2>
        </TableCell>
        <TableCell className="py-2.5 text-right font-mono text-sm font-normal tabular-nums text-muted-foreground">
          {amount === "—" ? amount : <FormattedAmount text={amount} />}
        </TableCell>
        {trailingEmptyCells > 0 ? <TableCell className="py-2.5" /> : null}
      </TableRow>
      {children}
    </TableBody>
  );
}

function AccountDesktopDraggableRow(
  props: Omit<AccountDesktopDataRowProps, "drag">,
) {
  const ownerKey = accountOwnerGroupKey(props.row.ownerLabel);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: accountOwnerDragId(props.row.id, "d"),
    disabled: props.isSaving,
    data: accountsOwnerDragData({
      ownerKey,
      name: props.row.name,
      accountType: props.row.accountType,
      logoUrl: props.row.institutionLogoUrl,
      institutionName: props.row.institutionName,
      isPortemonnaie: props.row.isPortemonnaie,
      statementBook: props.row.statementBook,
      ibanLast4: props.row.ibanLast4,
      hasBankLink: props.row.hasBankLink,
      aisRemoteKind: props.row.aisRemoteKind,
      nativeCurrency: props.row.nativeCurrency,
      network: props.row.network,
      totalValue: props.row.totalValue,
    }),
  });
  return (
    <AccountDesktopDataRow
      {...props}
      drag={{ attributes, listeners, setNodeRef, isDragging }}
    />
  );
}

type AccountDesktopDataRowProps = {
  row: AccountSettingsRow;
  hideOwner: boolean;
  mixedSources: boolean;
  statementGapLine: string | null;
  isSaving: boolean;
  formatLocale: string;
  baseCurrency: string;
  onRowClick: (
    row: AccountSettingsRow,
    event: MouseEvent<HTMLTableRowElement>,
  ) => void;
  onRowKeyDown: (
    row: AccountSettingsRow,
    event: KeyboardEvent<HTMLTableRowElement>,
  ) => void;
  relinkConnectionId?: string | null;
  onRelink?: (row: AccountSettingsRow, connectionId: string) => void;
  loanById: ReadonlyMap<string, AccountSettingsRow>;
  statementClosingByAccountId: Readonly<Record<string, number | null>>;
  hideEvents?: boolean;
  onOpenLinkedLoan?: (loan: AccountSettingsRow) => void;
  illiquidLayout?: boolean;
  linkedHomeFxMissing?: boolean;
  drag?: {
    attributes: object;
    listeners?: object;
    setNodeRef: (node: HTMLElement | null) => void;
    isDragging: boolean;
  };
};

function AccountDesktopDataRow({
  row,
  hideOwner,
  mixedSources,
  statementGapLine,
  isSaving,
  formatLocale,
  baseCurrency,
  onRowClick,
  onRowKeyDown,
  relinkConnectionId,
  onRelink,
  loanById,
  statementClosingByAccountId,
  hideEvents = false,
  onOpenLinkedLoan,
  illiquidLayout = false,
  linkedHomeFxMissing = false,
  drag,
}: AccountDesktopDataRowProps) {
  const copy = useAccountsCopy();
  const gapCopy = useStatementGapCopy();
  const accountDisplayName = useAccountDisplayName();
  const titleName = accountDisplayName(
    accountListTitleName(row.name, hideOwner, row.ibanLast4),
  );
  const last4Meta = accountListLast4Meta(row.ibanLast4);
  const bankDetails = accountListSourceLine({
    mixed: mixedSources,
    connectionStatus: row.connectionStatus,
    accountType: row.accountType,
    bankDetails: accountListBankDetailsLine({
      name: titleName,
      institutionName: row.institutionName,
    }),
    labels: copy.table.sourceLabels,
  });
  const land = row.illiquidMeta?.siteKind === "land";
  const misc = row.illiquidMeta?.itemKind === "misc";
  const typeLabel = land
    ? copy.illiquid.pickLabel("land")
    : misc
      ? copy.illiquid.pickLabel("misc")
      : copy.accountRowTypeLabel(row);
  const portemonnaie = accountListIsPortemonnaie(row);
  const kindLine = copy.illiquid.rowKindLine(row.accountType, row.illiquidMeta);
  const nativeCue = accountListNativeCurrencyCue(
    row.nativeCurrency,
    baseCurrency,
    {
      accountName: row.name,
      accountType: row.accountType,
    },
  );
  const nativeCueLabel = nativeCue
    ? copy.table.nativeCurrencyCueAria(nativeCue)
    : null;
  const eventsCount = accountListEventsCount(row);
  const hasIdentitySubline =
    illiquidLayout || Boolean(bankDetails || last4Meta || relinkConnectionId);

  return (
    <TableRow
      ref={drag?.setNodeRef}
      tabIndex={0}
      role="button"
      className={cn(
        ACCOUNTS_ROW_BASE_CLASS,
        isSaving && "opacity-70",
        drag && "cursor-grab",
        drag?.isDragging && "opacity-40",
      )}
      onClick={(event) => onRowClick(row, event)}
      onKeyDown={(event) => onRowKeyDown(row, event)}
      aria-label={
        illiquidLayout
          ? copy.table.editAccountAria(row.name)
          : copy.table.viewAccountHubAria(row.name)
      }
      {...(drag ? { ...drag.listeners, ...drag.attributes } : {})}
    >
      <TableCell>
        <div className="grid min-w-0 grid-cols-[2rem_minmax(0,1fr)] items-start gap-x-2.5">
          <AccountTypeMark
            type={land ? "land" : misc ? "misc" : row.accountType}
            label={typeLabel}
            logoUrl={row.institutionLogoUrl}
            institutionName={row.institutionName}
            cashOnHand={portemonnaie || isCashOnHandAccount(row)}
            accent={portemonnaie}
            card={isCardAccount(row)}
            statementBook={row.statementBook === true}
            bitcoinMark
            btcChain={row.network}
            className={
              hasIdentitySubline
                ? "row-start-1 row-span-2 self-center"
                : undefined
            }
          />
          <span className="flex min-h-6 min-w-0 items-center gap-1.5">
            <span className="truncate py-px font-medium leading-tight">
              {titleName}
            </span>
            {nativeCue && nativeCueLabel ? (
              <abbr
                className="shrink-0 captain-type-meta font-mono tabular-nums tracking-wide text-muted-foreground no-underline"
                title={nativeCueLabel}
              >
                {nativeCue}
              </abbr>
            ) : null}
          </span>
          {illiquidLayout ? (
            <span className="col-start-2 captain-type-meta text-muted-foreground">
              {kindLine}
            </span>
          ) : bankDetails || last4Meta || relinkConnectionId ? (
            <span className="col-start-2 flex min-w-0 items-center gap-2">
              {bankDetails ? (
                <span className="truncate captain-type-meta text-muted-foreground">
                  {bankDetails}
                </span>
              ) : null}
              {last4Meta ? (
                <span className="captain-type-meta shrink-0 font-mono tabular-nums text-muted-foreground">
                  {last4Meta}
                </span>
              ) : null}
              {relinkConnectionId && onRelink ? (
                <AccountAisRelinkButton
                  accountName={row.name}
                  onClick={() => onRelink(row, relinkConnectionId)}
                />
              ) : null}
            </span>
          ) : null}
          {illiquidLayout || !statementGapLine ? null : (
            <span className="col-start-2 mt-0.5 flex max-w-full items-start gap-1 text-xs leading-snug text-amber-700 dark:text-amber-400">
              <span className="min-w-0 truncate">{statementGapLine}</span>
              <span data-account-row-interactive>
                <CaptainInfoTip
                  text={gapCopy.hint}
                  ariaLabel={gapCopy.hint}
                  className="mt-0.5 shrink-0"
                />
              </span>
            </span>
          )}
        </div>
      </TableCell>
      {illiquidLayout ? null : (
        <TableCell className="align-middle">
          <AccountTypeStatusCell
            typeLabel={typeLabel}
            connectionStatus={row.connectionStatus}
            accountType={row.accountType}
            aisRemoteCount={row.aisRemoteCount}
            aisRemoteLabels={row.aisRemoteLabels}
            portemonnaie={portemonnaie}
          />
        </TableCell>
      )}
      {hideOwner ? null : (
        <TableCell className="max-w-[160px] align-middle">
          <span
            className={cn(
              "truncate text-sm",
              row.ownerLabel ? "text-foreground" : "text-muted-foreground/50",
            )}
          >
            {row.ownerLabel ?? "—"}
          </span>
        </TableCell>
      )}
      {hideEvents ? null : (
        <TableCell className="align-middle text-right">
          {eventsCount > 0 ? (
            <span className="captain-type-meta font-mono tabular-nums text-muted-foreground">
              {eventsCount.toLocaleString(numberFormatLocale(formatLocale))}
            </span>
          ) : (
            <span className="captain-type-meta text-muted-foreground/50">
              —
            </span>
          )}
        </TableCell>
      )}
      {illiquidLayout ? (
        <TableCell className="align-middle">
          <span
            className={cn(
              "captain-type-meta",
              row.includeInTotal === true
                ? "text-foreground"
                : "text-muted-foreground",
            )}
          >
            {row.includeInTotal === true
              ? copy.table.includedYes
              : copy.table.includedNo}
          </span>
        </TableCell>
      ) : null}
      <TableCell className="align-middle text-right font-mono text-sm font-medium tabular-nums">
        <AccountListValue
          row={row}
          loanById={loanById}
          statementClosingByAccountId={statementClosingByAccountId}
          baseCurrency={baseCurrency}
          formatLocale={formatLocale}
          onOpenLinkedLoan={onOpenLinkedLoan}
          hideIncludeWhisper={illiquidLayout}
          linkedHomeFxMissing={linkedHomeFxMissing}
        />
      </TableCell>
      {illiquidLayout ? (
        <TableCell className="align-middle">
          <span
            className={cn(
              "captain-type-meta tabular-nums",
              row.valueAsOf
                ? "text-muted-foreground"
                : "text-muted-foreground/50",
            )}
          >
            {row.valueAsOf ? (
              <FormattedDate text={formatDate(row.valueAsOf, formatLocale)} />
            ) : (
              "—"
            )}
          </span>
        </TableCell>
      ) : null}
    </TableRow>
  );
}
