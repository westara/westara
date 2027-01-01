"use client";

import { Check, ChevronDown, Link2 } from "lucide-react";
import { useState } from "react";

import { AccountTypeGlyph } from "@/components/captain/accounts/account-type-mark";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { accountOptionLabel } from "@/lib/captain/accounts/accounts-picker-client-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { cn } from "@/lib/utils";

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
  /** Inline hairline row inside the grouped Option 2 sheet card. */
  layout?: "stack" | "row";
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
  layout = "stack",
}: BudgetTransactionAccountFieldProps) {
  const [open, setOpen] = useState(false);
  const selected = cashAccounts.find((account) => account.id === accountId);

  function handleOpenChange(next: boolean) {
    if (next && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setOpen(next);
  }

  const picker = (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        id={`${formId}-account`}
        type="button"
        disabled={fieldsFrozen}
        aria-label={mini.accountAria}
        aria-required={isCreate || undefined}
        data-testid="budget-tx-account"
        data-value={accountId}
        className={cn(
          layout === "row"
            ? "captain-focus-ring flex h-9 max-w-[15rem] min-w-0 items-center justify-between gap-2 rounded-lg border border-border/50 bg-muted/25 px-2.5 text-left text-sm font-medium text-foreground transition-colors hover:border-border disabled:opacity-50"
            : "budget-form-select captain-touch captain-focus-ring flex h-11 w-full items-center justify-between gap-2 px-3 text-left text-sm",
        )}
      >
        <span
          className={cn(
            "flex min-w-0 items-center gap-2",
            layout === "row" && "justify-end",
          )}
        >
          {selected ? <AccountTypeGlyph type={selected.accountType} /> : null}
          <span
            className={cn(
              "truncate",
              !selected && "font-normal text-muted-foreground",
            )}
          >
            {selected ? accountOptionLabel(selected) : mini.accountRequired}
          </span>
        </span>
        <ChevronDown
          className="size-3.5 shrink-0 text-muted-foreground/70"
          aria-hidden
        />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        className="w-[min(20rem,calc(100vw-2rem))] max-h-[min(18rem,50dvh)] overflow-y-auto overscroll-contain p-1.5"
      >
        <div
          role="listbox"
          aria-label={mini.accountAria}
          className="space-y-0.5"
        >
          {cashAccounts.map((account) => {
            const active = account.id === accountId;
            return (
              <button
                key={account.id}
                type="button"
                role="option"
                aria-selected={active}
                data-testid={`budget-tx-account-option-${account.id}`}
                onClick={() => {
                  onAccountIdChange(account.id);
                  setOpen(false);
                }}
                className={cn(
                  "captain-touch flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors",
                  active
                    ? "bg-muted/70 font-medium text-foreground"
                    : "text-foreground/90 hover:bg-muted/40",
                )}
              >
                <AccountTypeGlyph type={account.accountType} />
                <span className="min-w-0 flex-1 truncate">
                  {accountOptionLabel(account)}
                </span>
                {active ? (
                  <Check
                    className="size-4 shrink-0 text-[var(--captain-gold)]"
                    aria-hidden
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );

  if (layout === "row") {
    return (
      <div
        className="px-4 py-1.5 md:px-0"
        data-testid={imported ? "budget-tx-imported-account" : undefined}
      >
        <div className="flex min-h-11 items-center justify-between gap-3">
          <Label
            htmlFor={`${formId}-account`}
            className="shrink-0 text-xs font-medium text-muted-foreground"
          >
            {mini.accountLabel}
          </Label>
          {accountsLoaded && cashAccounts.length === 0 ? (
            <p className="m-0 text-right text-xs text-[var(--captain-crimson)]">
              <a
                href="/accounts"
                className="font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
              >
                {mini.emptyAccountsCta}
              </a>
            </p>
          ) : (
            picker
          )}
        </div>
        {moveHint ? (
          <p className="m-0 pb-1 text-xs text-muted-foreground">{moveHint}</p>
        ) : null}
        {selectedAccountIsConnected ? (
          <p className="m-0 flex items-center gap-1.5 pb-1 text-xs text-muted-foreground">
            <Link2 className="size-3.5 shrink-0" aria-hidden />
            {mini.connectedAccountHint}
          </p>
        ) : null}
      </div>
    );
  }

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
        picker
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
