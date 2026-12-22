"use client";

import { Link2 } from "lucide-react";

import { Label } from "@/components/ui/label";
import { accountOptionLabel } from "@/lib/captain/accounts/accounts-picker-client-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";

/** Account picker of the booking mini sheet (split out of the sheet body). */
type BudgetTransactionAccountFieldProps = {
  formId: string;
  formLabelClass: string;
  mini: {
    accountLabel: string;
    emptyAccountsDescription: string;
    emptyAccountsCta: string;
    accountAria: string;
    accountRequired: string;
    unlinkedHint: string;
    connectedAccountHint: string;
  };
  mode: "create" | "edit";
  duplicating: boolean;
  isCreate: boolean;
  fieldsFrozen: boolean;
  accountsLoaded: boolean;
  cashAccounts: readonly AccountSettingsRow[];
  accountId: string;
  onAccountIdChange: (accountId: string) => void;
  selectedAccountIsConnected: boolean;
  /** Imported booking whose Konto may move (amount and date stay locked). */
  imported?: boolean;
  /** What a Konto change does. Shown once the captain picks another Konto. */
  moveHint?: string;
};

export function BudgetTransactionAccountField({
  formId,
  formLabelClass,
  mini,
  mode,
  duplicating,
  isCreate,
  fieldsFrozen,
  accountsLoaded,
  cashAccounts,
  accountId,
  onAccountIdChange,
  selectedAccountIsConnected,
  imported = false,
  moveHint,
}: BudgetTransactionAccountFieldProps) {
  return (
    <div
      className="budget-form-field"
      data-testid={imported ? "budget-tx-imported-account" : undefined}
    >
      <Label htmlFor={`${formId}-account`} className={formLabelClass}>
        {mini.accountLabel}
      </Label>
      {accountsLoaded && cashAccounts.length === 0 ? (
        <p className="budget-form-note text-[var(--captain-crimson)]">
          {mini.emptyAccountsDescription}{" "}
          <a
            href="/accounts"
            className="font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
          >
            {mini.emptyAccountsCta}
          </a>
        </p>
      ) : (
        <select
          id={`${formId}-account`}
          data-testid="budget-tx-account"
          value={accountId}
          required={isCreate}
          disabled={fieldsFrozen}
          onChange={(event) => onAccountIdChange(event.target.value)}
          aria-label={mini.accountAria}
          className="budget-form-select captain-touch h-11 w-full"
        >
          <option value="">{mini.accountRequired}</option>
          {cashAccounts.length === 0 && accountId ? (
            <option value={accountId} />
          ) : null}
          {cashAccounts.map((account) => (
            <option key={account.id} value={account.id}>
              {accountOptionLabel(account)}
            </option>
          ))}
        </select>
      )}
      {mode === "edit" &&
      !duplicating &&
      accountsLoaded &&
      !accountId.trim() &&
      cashAccounts.length > 0 ? (
        <p className="budget-form-note text-muted-foreground">
          {mini.unlinkedHint}
        </p>
      ) : null}
      {moveHint ? (
        <p className="budget-form-note text-muted-foreground">{moveHint}</p>
      ) : null}
      {selectedAccountIsConnected ? (
        <p className="budget-form-field__meta flex items-center gap-1.5">
          <Link2 className="size-3.5 shrink-0" aria-hidden />
          {mini.connectedAccountHint}
        </p>
      ) : null}
    </div>
  );
}
