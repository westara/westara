"use client";

import { useDraggable, useDroppable } from "@dnd-kit/core";
import { type ReactNode, useMemo } from "react";

import { AccountAisRelinkButton } from "@/components/captain/accounts/account-ais-relink-button";
import { AccountConnectionBadge } from "@/components/captain/accounts/account-connection-badge";
import {
  AccountListValue,
  formatIlliquidOwnerGroupAmount,
} from "@/components/captain/accounts/account-list-value";
import { AccountTypeMark } from "@/components/captain/accounts/account-type-mark";
import { accountsOwnerDragData } from "@/components/captain/accounts/accounts-owner-dnd";
import { AccountsOwnerGroupHeader } from "@/components/captain/accounts/accounts-owner-group-header";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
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
  sortAccountsByBankThenName,
} from "@/lib/captain/accounts/accounts-owner-groups-shared";
import {
  accountListBankDetailsLine,
  accountListLast4Meta,
  accountMobileListIdentity,
} from "@/lib/captain/accounts/accounts-picker-client-shared";
import {
  type AccountSettingsRow,
  accountConnectionBadge,
  accountListIsPortemonnaie,
  isCardAccount,
  isCashOnHandAccount,
} from "@/lib/captain/accounts/accounts-settings-shared";
import {
  accountListSourceLine,
  accountsListHasMixedSources,
} from "@/lib/captain/accounts/accounts-source-shared";
import { linkedLoanIdsHeldForMissingHomeFx } from "@/lib/captain/accounts/illiquid-net-shared";
import {
  type AccountStatementRow,
  buildAccountStatementGapLine,
} from "@/lib/captain/budget/budget-statement-shared";
import { formatDate, formatMoney } from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import { cn } from "@/lib/utils";

type AccountsMobileCardsProps = {
  rows: AccountSettingsRow[];
  statementByAccountId?: Record<string, AccountStatementRow>;
  savingIds: ReadonlySet<string>;
  onView: (row: AccountSettingsRow) => void;
  relinkByAccountId?: ReadonlyMap<string, string>;
  onRelink?: (row: AccountSettingsRow, connectionId: string) => void;
  /** Portfolio reporting currency for the gold value. */
  baseCurrency?: string;
  groupByOwner?: boolean;
  /** Section by bank. Not droppable. Owner stays on the card. */
  groupByBank?: boolean;
  keepOwnerKeys?: readonly string[];
  onMoveToOwner?: (accountId: string, ownerLabel: string | null) => void;
  loanById?: ReadonlyMap<string, AccountSettingsRow>;
  illiquidLayout?: boolean;
  illiquidModuleEnabled?: boolean;
  onOpenLinkedLoan?: (loan: AccountSettingsRow) => void;
};

export function AccountsMobileCards({
  rows,
  statementByAccountId = {},
  savingIds,
  onView,
  relinkByAccountId,
  onRelink,
  baseCurrency = DEFAULT_PORTFOLIO_BASE,
  groupByOwner = false,
  groupByBank = false,
  keepOwnerKeys,
  loanById,
  illiquidLayout = false,
  illiquidModuleEnabled = true,
  onOpenLinkedLoan,
}: AccountsMobileCardsProps) {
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
  const orderedRows = sortAccountsByBankThenName(rows, formatLocale);
  const ownerGroups = groupByOwner
    ? groupAccountsByOwner(orderedRows, {
        locale: formatLocale,
        keepKeys: keepOwnerKeys,
      })
    : null;
  const bankGroups =
    groupByBank && !groupByOwner
      ? groupAccountsByBank(orderedRows, { locale: formatLocale })
      : null;

  function statementGapLine(row: AccountSettingsRow): string | null {
    const statement = statementByAccountId[row.id];
    if (!statement) return null;
    return buildAccountStatementGapLine(statement, formatLocale, gapCopy, {
      asOfDate: row.cashOpeningAsOf,
      updatedAt: row.cashOpeningUpdatedAt,
    });
  }

  if (ownerGroups) {
    const grouped = (
      <section
        className="fleet-stagger md:hidden"
        aria-label={
          illiquidLayout ? copy.illiquid.listAria : copy.table.listAria
        }
      >
        {ownerGroups.map((group) => {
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
            <OwnerMobileSection
              key={group.key || "unassigned"}
              ownerKey={group.key}
              title={title}
              count={group.rows.length}
              amount={amount}
              countLabel={
                illiquidLayout
                  ? copy.illiquid.ownerGroupCount(group.rows.length)
                  : undefined
              }
              ariaLabel={copy.table.ownerGroupAria(
                title,
                group.rows.length,
                amount,
              )}
            >
              {group.rows.map((row) => (
                <AccountMobileDraggableCard
                  key={row.id}
                  row={row}
                  hideOwner
                  mixedSources={mixedSources}
                  gapLine={statementGapLine(row)}
                  isSaving={savingIds.has(row.id)}
                  formatLocale={formatLocale}
                  baseCurrency={baseCurrency}
                  onView={onView}
                  relinkConnectionId={relinkByAccountId?.get(row.id) ?? null}
                  onRelink={onRelink}
                  loanById={loans}
                  statementClosingByAccountId={statementClosingByAccountId}
                  illiquidLayout={illiquidLayout}
                  onOpenLinkedLoan={onOpenLinkedLoan}
                  linkedHomeFxMissing={fxHeldLoanIds.has(row.id)}
                />
              ))}
              {group.rows.length === 0 ? (
                <div className="h-10" aria-hidden />
              ) : null}
            </OwnerMobileSection>
          );
        })}
      </section>
    );
    return grouped;
  }

  if (bankGroups) {
    return (
      <section
        className="fleet-stagger md:hidden"
        aria-label={
          illiquidLayout ? copy.illiquid.listAria : copy.table.listAria
        }
      >
        {bankGroups.map((group) => {
          const title = group.label ?? copy.table.bankUnassigned;
          const amount = formatMoney(
            group.totalValue,
            baseCurrency,
            true,
            formatLocale,
          );
          return (
            <section
              key={group.key || "unassigned"}
              aria-label={copy.table.ownerGroupAria(
                title,
                group.rows.length,
                amount,
              )}
              className="accounts-owner-section"
            >
              <AccountsOwnerGroupHeader
                title={title}
                count={group.rows.length}
                amount={amount}
                namedOwner={false}
                className="accounts-group-header--bank"
              />
              <ul className="accounts-mobile-list">
                {group.rows.map((row) => (
                  <AccountMobileCard
                    key={row.id}
                    row={row}
                    hideOwner={false}
                    mixedSources={mixedSources}
                    gapLine={statementGapLine(row)}
                    isSaving={savingIds.has(row.id)}
                    formatLocale={formatLocale}
                    baseCurrency={baseCurrency}
                    onView={onView}
                    relinkConnectionId={relinkByAccountId?.get(row.id) ?? null}
                    onRelink={onRelink}
                    loanById={loans}
                    statementClosingByAccountId={statementClosingByAccountId}
                    illiquidLayout={illiquidLayout}
                    onOpenLinkedLoan={onOpenLinkedLoan}
                    linkedHomeFxMissing={fxHeldLoanIds.has(row.id)}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </section>
    );
  }

  return (
    <ul
      className="accounts-mobile-list fleet-stagger md:hidden"
      aria-label={illiquidLayout ? copy.illiquid.listAria : copy.table.listAria}
    >
      {orderedRows.map((row) => (
        <AccountMobileCard
          key={row.id}
          row={row}
          hideOwner={false}
          mixedSources={mixedSources}
          gapLine={statementGapLine(row)}
          isSaving={savingIds.has(row.id)}
          formatLocale={formatLocale}
          baseCurrency={baseCurrency}
          onView={onView}
          relinkConnectionId={relinkByAccountId?.get(row.id) ?? null}
          onRelink={onRelink}
          loanById={loans}
          statementClosingByAccountId={statementClosingByAccountId}
          illiquidLayout={illiquidLayout}
          onOpenLinkedLoan={onOpenLinkedLoan}
          linkedHomeFxMissing={fxHeldLoanIds.has(row.id)}
        />
      ))}
    </ul>
  );
}

function OwnerMobileSection({
  ownerKey,
  title,
  count,
  amount,
  ariaLabel,
  countLabel,
  children,
}: {
  ownerKey: string;
  title: string;
  count: number;
  amount: string;
  ariaLabel: string;
  countLabel?: string;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: accountOwnerDroppableId(ownerKey, "m"),
  });
  return (
    <section
      ref={setNodeRef}
      aria-label={ariaLabel}
      className={cn("accounts-owner-section", isOver && "bg-muted/40")}
    >
      <AccountsOwnerGroupHeader
        title={title}
        count={count}
        amount={amount}
        countLabel={countLabel}
        namedOwner={Boolean(ownerKey)}
      />
      <ul className="accounts-mobile-list">{children}</ul>
    </section>
  );
}

function AccountMobileDraggableCard(
  props: Omit<AccountMobileCardProps, "drag">,
) {
  const ownerKey = accountOwnerGroupKey(props.row.ownerLabel);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: accountOwnerDragId(props.row.id, "m"),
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
    <AccountMobileCard
      {...props}
      drag={{ attributes, listeners, setNodeRef, isDragging }}
    />
  );
}

type AccountMobileCardProps = {
  row: AccountSettingsRow;
  hideOwner: boolean;
  mixedSources: boolean;
  gapLine: string | null;
  isSaving: boolean;
  formatLocale: string;
  baseCurrency: string;
  onView: (row: AccountSettingsRow) => void;
  relinkConnectionId?: string | null;
  onRelink?: (row: AccountSettingsRow, connectionId: string) => void;
  loanById: ReadonlyMap<string, AccountSettingsRow>;
  statementClosingByAccountId: Readonly<Record<string, number | null>>;
  illiquidLayout?: boolean;
  onOpenLinkedLoan?: (loan: AccountSettingsRow) => void;
  linkedHomeFxMissing?: boolean;
  drag?: {
    attributes: object;
    listeners?: object;
    setNodeRef: (node: HTMLElement | null) => void;
    isDragging: boolean;
  };
};

function AccountMobileCard({
  row,
  hideOwner,
  mixedSources,
  gapLine,
  isSaving,
  formatLocale,
  baseCurrency,
  onView,
  relinkConnectionId,
  onRelink,
  loanById,
  statementClosingByAccountId,
  illiquidLayout = false,
  onOpenLinkedLoan,
  linkedHomeFxMissing = false,
  drag,
}: AccountMobileCardProps) {
  const copy = useAccountsCopy();
  const gapCopy = useStatementGapCopy();
  const accountDisplayName = useAccountDisplayName();
  const land = row.illiquidMeta?.siteKind === "land";
  const misc = row.illiquidMeta?.itemKind === "misc";
  const typeLabel = land
    ? copy.illiquid.pickLabel("land")
    : misc
      ? copy.illiquid.pickLabel("misc")
      : copy.accountRowTypeLabel(row);
  const portemonnaie = accountListIsPortemonnaie(row);
  const kindLine = copy.illiquid.rowKindLine(row.accountType, row.illiquidMeta);
  const titleName = accountDisplayName(
    accountListTitleName(row.name, hideOwner, row.ibanLast4),
  );
  const identity = hideOwner ? null : accountMobileListIdentity(row);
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
  const metaLead = [identity, typeLabel, bankDetails]
    .filter(Boolean)
    .join(" · ");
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
  const hasMetaRow = Boolean(
    accountConnectionBadge(row.connectionStatus) ||
      metaLead ||
      last4Meta ||
      (relinkConnectionId && onRelink),
  );
  const hasIdentitySubline = illiquidLayout || hasMetaRow;

  return (
    <li ref={drag?.setNodeRef} className={cn(drag?.isDragging && "opacity-40")}>
      <div
        className={cn(
          "accounts-mobile-row relative hover:bg-[var(--foreground-3)]",
          isSaving && "opacity-70",
          drag && "cursor-grab",
        )}
      >
        <button
          type="button"
          className={cn(
            "captain-touch absolute inset-0 z-0",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--captain-gold)]/30",
          )}
          onClick={() => onView(row)}
          aria-label={
            illiquidLayout
              ? copy.table.editAccountAria(row.name)
              : copy.table.viewAccountHubAria(row.name)
          }
          {...(drag ? { ...drag.listeners, ...drag.attributes } : {})}
        />

        <div className="pointer-events-none relative z-10 grid min-h-[4.5rem] grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2.5 py-3.5">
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
            labelled
            className={cn(
              "col-start-1 row-start-1 pointer-events-none",
              hasIdentitySubline && "row-span-2 self-center",
            )}
          />
          <p className="row-start-1 min-w-0 truncate text-base font-semibold leading-6 text-foreground">
            {titleName}
          </p>
          <span className="row-start-1 flex shrink-0 items-baseline gap-1.5">
            <span className="whitespace-nowrap font-mono text-base font-semibold leading-6 tabular-nums">
              <AccountListValue
                row={row}
                loanById={loanById}
                statementClosingByAccountId={statementClosingByAccountId}
                baseCurrency={baseCurrency}
                formatLocale={formatLocale}
                onOpenLinkedLoan={onOpenLinkedLoan}
                linkedHomeFxMissing={linkedHomeFxMissing}
              />
            </span>
            {nativeCue && nativeCueLabel ? (
              <abbr
                className="captain-type-meta font-mono tabular-nums tracking-wide text-muted-foreground no-underline"
                title={nativeCueLabel}
              >
                {nativeCue}
              </abbr>
            ) : null}
          </span>

          {illiquidLayout ? (
            <p className="col-span-2 col-start-2 captain-type-meta mt-1 min-w-0 truncate text-muted-foreground">
              <FormattedNumericText
                text={`${kindLine} · ${
                  row.valueAsOf ? formatDate(row.valueAsOf, formatLocale) : "—"
                }`}
              />
            </p>
          ) : hasMetaRow ? (
            <div className="col-span-2 col-start-2 mt-1 flex min-w-0 items-center gap-1.5">
              <AccountConnectionBadge
                connectionStatus={row.connectionStatus}
                accountType={row.accountType}
                aisRemoteCount={row.aisRemoteCount}
                aisRemoteLabels={row.aisRemoteLabels}
                compact
                className="shrink-0"
              />
              {metaLead ? (
                <p className="captain-type-meta min-w-0 truncate text-muted-foreground">
                  {metaLead}
                </p>
              ) : null}
              {last4Meta ? (
                <span className="captain-type-meta shrink-0 font-mono tabular-nums text-muted-foreground">
                  {last4Meta}
                </span>
              ) : null}
              {relinkConnectionId && onRelink ? (
                <AccountAisRelinkButton
                  accountName={row.name}
                  className="pointer-events-auto captain-touch min-h-11"
                  onClick={() => onRelink(row, relinkConnectionId)}
                />
              ) : null}
            </div>
          ) : null}
          {illiquidLayout || !gapLine ? null : (
            <p
              className="col-span-2 col-start-2 captain-type-meta mt-1 text-amber-700 dark:text-amber-400"
              title={gapCopy.hint}
            >
              {gapLine}
            </p>
          )}
        </div>
      </div>
    </li>
  );
}
