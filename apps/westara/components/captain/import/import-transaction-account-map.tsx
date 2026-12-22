"use client";

import { Label } from "@/components/ui/label";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useImportCopy } from "@/hooks/use-import-copy";
import { formatDate } from "@/lib/captain/core/formatters";
import type { ImportSourceAccount } from "@/lib/captain/import/import-source-account-shared";
import type { ImportAccountOption } from "@/lib/captain/import/import-transaction-accounts-shared";
import {
  accountsForImportTransactionPicker,
  IMPORT_UNASSIGNED_ACCOUNT_KEY,
  importAccountOptionLabel,
  listBrokerWorkbookAccountCandidates,
  type TransactionAccountMapping,
  workbookAccountNeedsExplicitPick,
} from "@/lib/captain/import/import-transaction-accounts-shared";
import { cn } from "@/lib/utils";

type ImportTransactionAccountMapProps = {
  accountKeys: string[];
  accountCounts?: Record<string, number>;
  accounts: ImportAccountOption[];
  mapping: TransactionAccountMapping;
  onMappingChange: (mapping: TransactionAccountMapping) => void;
  sourceAccount?: ImportSourceAccount;
};

function orderedPickerAccounts(
  key: string,
  accounts: ImportAccountOption[],
): {
  candidates: ImportAccountOption[];
  ordered: ImportAccountOption[];
} {
  const pickerAccounts = accountsForImportTransactionPicker(key, accounts);
  const candidates = listBrokerWorkbookAccountCandidates(key, pickerAccounts);
  const candidateIds = new Set(candidates.map((account) => account.id));
  const ordered =
    candidates.length > 0
      ? [
          ...candidates,
          ...pickerAccounts.filter((account) => !candidateIds.has(account.id)),
        ]
      : pickerAccounts;
  return { candidates, ordered };
}

function AccountSelect({
  id,
  value,
  needsPick,
  emptyLabel,
  accounts,
  onChange,
}: {
  id: string;
  value: string;
  needsPick: boolean;
  emptyLabel: string;
  accounts: ImportAccountOption[];
  onChange: (accountId: string) => void;
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={cn(
        "captain-select captain-focus-ring h-11 min-h-11 w-full px-3 text-base sm:h-10 sm:min-h-10 sm:text-sm",
        needsPick && "border-[var(--captain-gold)]/40",
      )}
    >
      <option value="">{emptyLabel}</option>
      {accounts.map((account) => (
        <option key={account.id} value={account.id}>
          {importAccountOptionLabel(account)}
        </option>
      ))}
    </select>
  );
}

function sourceIdentityLine(
  source: ImportSourceAccount,
  depotLabel: (number: string) => string,
  formatLocale: string,
): string | null {
  const parts: string[] = [];
  if (source.depotNumber) parts.push(depotLabel(source.depotNumber));
  if (source.holder) parts.push(source.holder);
  const from = source.periodFrom
    ? formatDate(source.periodFrom, formatLocale)
    : "";
  const to = source.periodTo ? formatDate(source.periodTo, formatLocale) : "";
  if (from && to && from !== "—" && to !== "—") parts.push(`${from}–${to}`);
  else if ((from && from !== "—") || (to && to !== "—")) parts.push(from || to);
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function ImportTransactionAccountMap({
  accountKeys,
  accountCounts = {},
  accounts,
  mapping,
  onMappingChange,
  sourceAccount,
}: ImportTransactionAccountMapProps) {
  const copy = useImportCopy();
  const formatLocale = useFormatLocale();

  if (accountKeys.length === 0) return null;

  const hasPickerAccounts = accountKeys.some(
    (key) => accountsForImportTransactionPicker(key, accounts).length > 0,
  );
  const needsExplicitPick = accountKeys.some((key) =>
    workbookAccountNeedsExplicitPick(key, accounts, mapping),
  );
  const identity = sourceAccount
    ? sourceIdentityLine(
        sourceAccount,
        copy.transactionAccounts.sourceDepot,
        formatLocale,
      )
    : null;

  const soleKey = accountKeys.length === 1 ? accountKeys[0] : null;
  const singleSettled =
    soleKey != null && hasPickerAccounts && !needsExplicitPick;

  if (!hasPickerAccounts) {
    return (
      <p className="text-sm text-[var(--captain-crimson)]">
        {copy.transactionAccounts.createAccountFirst}
      </p>
    );
  }

  const assign = (key: string, accountId: string) => {
    const next = { ...mapping };
    if (accountId) next[key] = accountId;
    else delete next[key];
    onMappingChange(next);
  };

  if (singleSettled && soleKey) {
    const { ordered } = orderedPickerAccounts(soleKey, accounts);
    const count = accountCounts[soleKey];
    const countLabel =
      count != null ? copy.transactionAccounts.transactionCount(count) : null;
    const meta = [
      identity
        ? `${copy.transactionAccounts.sourceCaption} · ${identity}`
        : null,
      countLabel,
    ]
      .filter((part): part is string => Boolean(part))
      .join(" · ");
    const selectId = `import-tx-account-${soleKey}`;
    return (
      <div className="space-y-1.5" data-testid="import-account-destination">
        <Label
          htmlFor={selectId}
          className="captain-type-label text-muted-foreground"
        >
          {copy.transactionAccounts.title}
        </Label>
        {meta ? (
          <p className="captain-type-meta text-muted-foreground">{meta}</p>
        ) : (
          <p className="captain-type-meta text-muted-foreground">
            {copy.transactionAccounts.description}
          </p>
        )}
        <AccountSelect
          id={selectId}
          value={mapping[soleKey] ?? ""}
          needsPick={false}
          emptyLabel={copy.transactionAccounts.selectAccount}
          accounts={ordered}
          onChange={(accountId) => assign(soleKey, accountId)}
        />
      </div>
    );
  }

  return (
    <section className="space-y-3">
      <div className="space-y-1">
        <p className="text-sm font-semibold tracking-tight">
          {copy.transactionAccounts.title}
        </p>
        {identity ? (
          <p className="captain-type-meta text-muted-foreground">
            {copy.transactionAccounts.sourceCaption}
            {" · "}
            {identity}
          </p>
        ) : (
          <p className="captain-type-meta text-muted-foreground">
            {copy.transactionAccounts.description}
          </p>
        )}
        {needsExplicitPick ? (
          <p className="text-sm font-medium text-[var(--captain-gold)]">
            {copy.transactionAccounts.multiDepotHint}
          </p>
        ) : null}
      </div>

      <ul className="space-y-2">
        {accountKeys.map((key) => {
          const selectId = `import-tx-account-${key}`;
          const label = copy.txAccountKeyLabel(key);
          const count = accountCounts[key];
          const { candidates, ordered } = orderedPickerAccounts(key, accounts);
          const needsPick = workbookAccountNeedsExplicitPick(
            key,
            accounts,
            mapping,
          );
          const metaParts: string[] = [];
          if (count != null) {
            metaParts.push(copy.transactionAccounts.transactionCount(count));
          }
          if (key === IMPORT_UNASSIGNED_ACCOUNT_KEY) {
            metaParts.push(copy.transactionAccounts.rowsMissingAccount);
          }
          if (candidates.length > 1) {
            metaParts.push(
              copy.transactionAccounts.candidateAccounts(
                candidates.map((account) => account.name).join(", "),
              ),
            );
          }
          return (
            <li
              key={key}
              className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] sm:items-center sm:gap-4"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">{label}</p>
                {metaParts.length > 0 ? (
                  <p className="mt-0.5 captain-type-meta text-muted-foreground">
                    {metaParts.join(" · ")}
                  </p>
                ) : null}
              </div>
              <div className="min-w-0">
                <Label htmlFor={selectId} className="sr-only">
                  {copy.transactionAccounts.fleetAccountAria(label)}
                </Label>
                <AccountSelect
                  id={selectId}
                  value={mapping[key] ?? ""}
                  needsPick={needsPick}
                  emptyLabel={
                    needsPick
                      ? copy.transactionAccounts.selectDepot
                      : copy.transactionAccounts.selectAccount
                  }
                  accounts={ordered}
                  onChange={(accountId) => assign(key, accountId)}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
