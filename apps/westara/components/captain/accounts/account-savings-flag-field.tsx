"use client";

import { resolveSavingsAccount } from "@/lib/captain/budget/savings-shared";

type AccountSavingsFlagFieldProps = {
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

/** Sparkonto switch for cash and depot accounts. The checked state follows the guess until the captain moves it. */
export function AccountSavingsFlagField({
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
  const checked = resolveSavingsAccount({
    accountType,
    name,
    savingsAccount,
    statementBook,
  });
  return (
    <label
      htmlFor={`${formId}-savings`}
      className="captain-touch captain-focus-ring flex min-h-11 cursor-pointer items-start gap-3 rounded-md py-2"
    >
      <input
        id={`${formId}-savings`}
        type="checkbox"
        checked={checked}
        data-testid="account-savings-flag"
        onChange={(event) => onChange(event.target.checked)}
        disabled={disabled}
        className="mt-1 size-4 shrink-0 rounded border-border accent-[var(--captain-gold)]"
      />
      <span className="min-w-0 space-y-0.5">
        <span className="block text-sm font-medium leading-snug">{label}</span>
        <span className="captain-type-meta block leading-snug text-muted-foreground">
          {hint}
        </span>
      </span>
    </label>
  );
}
