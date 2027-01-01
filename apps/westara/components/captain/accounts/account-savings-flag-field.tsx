"use client";

import { formSavingsAccount } from "@/lib/captain/budget/savings-shared";
import { cn } from "@/lib/utils";

type AccountSavingsFlagFieldProps = {
  mode: "create" | "edit";
  formId: string;
  accountType: string;
  name: string;
  savingsAccount: boolean | null;
  statementBook?: boolean;
  label: string;
  hint: string;
  disabled?: boolean;
  onChange: (savingsAccount: boolean) => void;
};

/** Sparkonto switch for cash and depot accounts. New cash accounts start ticked, unless the name says current account; it follows the name until the captain moves it. */
export function AccountSavingsFlagField({
  mode,
  formId,
  accountType,
  name,
  savingsAccount,
  statementBook = false,
  label,
  hint,
  disabled = false,
  onChange,
}: AccountSavingsFlagFieldProps) {
  if (accountType !== "bank_cash" && accountType !== "bank_portfolio") {
    return null;
  }
  const checked = formSavingsAccount(
    { accountType, name, savingsAccount, statementBook },
    mode,
  );
  return (
    <label
      htmlFor={`${formId}-savings`}
      className={cn(
        "captain-touch flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/60 px-3.5 py-2.5 md:rounded-none md:border-x-0 md:border-y md:bg-transparent md:px-0",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <span className="min-w-0 space-y-0.5">
        <span className="block text-sm font-medium leading-snug text-foreground">
          {label}
        </span>
        <span className="captain-type-meta block leading-snug text-muted-foreground">
          {hint}
        </span>
      </span>
      <span className="relative inline-flex shrink-0 items-center">
        <input
          id={`${formId}-savings`}
          type="checkbox"
          role="switch"
          aria-checked={checked}
          checked={checked}
          data-testid="account-savings-flag"
          onChange={(event) => onChange(event.target.checked)}
          disabled={disabled}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className={cn(
            "h-6 w-10 rounded-full p-0.5 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--captain-gold)]/50",
            checked ? "bg-[var(--captain-gold)]" : "bg-muted-foreground/25",
          )}
        >
          <span
            className={cn(
              "block size-5 rounded-full bg-white shadow-xs transition-transform",
              checked ? "translate-x-4" : "translate-x-0",
            )}
          />
        </span>
      </span>
    </label>
  );
}
