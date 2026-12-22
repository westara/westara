"use client";

import { AccountTypeMark } from "@/components/captain/accounts/account-type-mark";
import { useAccountDisplayName } from "@/hooks/use-account-display-name";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import {
  accountIdentitySubtitle,
  accountPickerDropdownLabel,
} from "@/lib/captain/accounts/accounts-picker-client-shared";
import {
  isCardAccount,
  isCashOnHandAccount,
} from "@/lib/captain/accounts/accounts-settings-shared";
import { cn } from "@/lib/utils";

export type AccountPickerOption = {
  id: string;
  name: string;
  color: string | null;
  accountType?: string | null;
  network?: string | null;
  ownerLabel?: string | null;
  institutionName?: string | null;
  ibanLast4?: string | null;
  institutionLogoUrl?: string | null;
  aisRemoteKind?: string | null;
  isPortemonnaie?: boolean | null;
  statementBook?: boolean | null;
};

/** Prefer cards for a short list; collapse to a select when the sheet would flood. */
export const ACCOUNT_PICKER_CARD_THRESHOLD = 4;

function AccountTypeOwnerRow({
  typeLabel,
  ownerLabel,
  identitySubtitle,
  centered = false,
}: {
  typeLabel?: string | null;
  ownerLabel?: string | null;
  /** Institution · ····last4 when richer than owner alone. */
  identitySubtitle?: string | null;
  centered?: boolean;
}) {
  const owner = ownerLabel?.trim();
  const identity = identitySubtitle?.trim();
  const secondary = identity || owner || null;
  const type = typeLabel?.trim() || null;
  if (!type && !secondary) return null;

  return (
    <span
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-1",
        centered && "justify-center",
      )}
    >
      {type ? (
        <span className="captain-type-meta shrink-0 text-muted-foreground">
          {type}
        </span>
      ) : null}
      {secondary ? (
        <>
          {type ? (
            <span className="shrink-0 captain-type-meta text-muted-foreground/60">
              ·
            </span>
          ) : null}
          <span
            className="min-w-0 truncate captain-type-meta text-muted-foreground"
            translate="no"
          >
            {secondary}
          </span>
        </>
      ) : null}
    </span>
  );
}

export type AccountPickerLayout = "list" | "grid" | "cards" | "select" | "auto";

type AccountPickerProps = {
  id: string;
  label?: string;
  accounts: AccountPickerOption[];
  value: string;
  onChange: (accountId: string) => void;
  disabled?: boolean;
  /**
   * `auto` (default for calm sheets): cards when ≤4 accounts, select when more.
   * Use `cards` / `list` / `grid` to force a dense chooser.
   */
  layout?: AccountPickerLayout;
  /** Lighter card chrome for calm trade-sheet layouts. */
  cardTone?: "default" | "light";
  hideLabel?: boolean;
};

function pickerAccountTypeLabel(
  copy: {
    accountRowTypeLabel: (row: {
      accountType: string;
      network?: string | null;
      aisRemoteKind?: string | null;
      isPortemonnaie?: boolean | null;
      statementBook?: boolean | null;
    }) => string;
  },
  account: AccountPickerOption,
): string | null {
  if (!account.accountType) return null;
  return copy.accountRowTypeLabel({
    accountType: account.accountType,
    network: account.network,
    aisRemoteKind: account.aisRemoteKind,
    isPortemonnaie: account.isPortemonnaie,
    statementBook: account.statementBook,
  });
}

function resolveLayout(
  layout: AccountPickerLayout,
  accountCount: number,
): Exclude<AccountPickerLayout, "auto"> {
  if (layout !== "auto") return layout;
  return accountCount > ACCOUNT_PICKER_CARD_THRESHOLD ? "select" : "cards";
}

/**
 * Account chooser for sheets. Identity = mark + name + muted type + owner.
 */
export function AccountPicker({
  id,
  label,
  accounts,
  value,
  onChange,
  disabled = false,
  layout = "auto",
  cardTone = "default",
  hideLabel = false,
}: AccountPickerProps) {
  const copy = useAccountsCopy();
  const resolvedLabel = label ?? copy.pickerLabel;
  const accountDisplayName = useAccountDisplayName();
  const resolvedLayout = resolveLayout(layout, accounts.length);
  const selected = accounts.find((account) => account.id === value) ?? null;
  const selectedTypeLabel = selected
    ? pickerAccountTypeLabel(copy, selected)
    : null;
  const selectedIdentity = selected ? accountIdentitySubtitle(selected) : null;

  if (resolvedLayout === "select") {
    return (
      <div className={cn(hideLabel ? "space-y-0" : "space-y-3")}>
        {hideLabel ? (
          <label htmlFor={id} className="sr-only">
            {resolvedLabel}
          </label>
        ) : (
          <label htmlFor={id} className="captain-field-label">
            {resolvedLabel}
          </label>
        )}
        <select
          id={id}
          data-testid={`${id}-select`}
          value={value}
          disabled={disabled || accounts.length === 0}
          onChange={(event) => onChange(event.target.value)}
          className="captain-select captain-touch h-11 min-h-11 w-full min-w-0 text-base sm:h-10 sm:min-h-10 sm:text-sm"
        >
          {accounts.length === 0 ? (
            <option value="">{resolvedLabel}</option>
          ) : null}
          {accounts.map((account) => {
            const typeLabel = pickerAccountTypeLabel(copy, account);
            return (
              <option key={account.id} value={account.id}>
                {accountPickerDropdownLabel({
                  displayName: accountDisplayName(account.name),
                  typeLabel,
                  ownerLabel: account.ownerLabel,
                })}
              </option>
            );
          })}
        </select>
        {selected ? (
          <div className="mt-2 flex min-w-0 items-center gap-2 px-0.5">
            {selected.accountType ? (
              <AccountTypeMark
                type={selected.accountType}
                label={selectedTypeLabel ?? selected.accountType}
                logoUrl={selected.institutionLogoUrl}
                institutionName={selected.institutionName}
                cashOnHand={isCashOnHandAccount(selected)}
                card={isCardAccount(selected)}
                bitcoinMark
                btcChain={selected.network}
              />
            ) : null}
            <AccountTypeOwnerRow
              typeLabel={selectedTypeLabel}
              ownerLabel={selected.ownerLabel}
              identitySubtitle={selectedIdentity}
            />
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <fieldset
      className={cn("border-0 p-0", hideLabel ? "space-y-0" : "space-y-3")}
    >
      <legend className={hideLabel ? "sr-only" : "captain-field-label"}>
        {resolvedLabel}
      </legend>
      <div
        className={cn(
          resolvedLayout === "cards" &&
            (cardTone === "light"
              ? "grid grid-cols-2 gap-2"
              : "grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 md:gap-4"),
          resolvedLayout === "grid" && "grid gap-2 sm:grid-cols-2",
          resolvedLayout === "list" &&
            "captain-scroll-hint flex flex-col gap-1.5",
          accounts.length > 4 &&
            resolvedLayout === "list" &&
            "max-h-48 overflow-y-auto pr-1",
        )}
      >
        {accounts.map((account) => {
          const isSelected = value === account.id;
          const typeLabel = pickerAccountTypeLabel(copy, account);
          const identity = accountIdentitySubtitle(account);
          const optionId = `${id}-${account.id}`;

          if (resolvedLayout === "cards") {
            return (
              <label
                key={account.id}
                htmlFor={optionId}
                className={cn(
                  "captain-account-card group flex cursor-pointer transition-all duration-200",
                  cardTone === "light"
                    ? "captain-account-card--light captain-account-card--compact flex min-h-11 flex-row items-center gap-2.5 px-2.5 py-2 text-left"
                    : "min-h-[5.5rem] flex-col items-center justify-center gap-2.5 px-3 py-4 text-center",
                  isSelected && "captain-account-card--selected",
                  disabled && "pointer-events-none opacity-60",
                )}
              >
                <input
                  type="radio"
                  id={optionId}
                  name={id}
                  value={account.id}
                  checked={isSelected}
                  disabled={disabled}
                  className="sr-only"
                  onChange={() => onChange(account.id)}
                />
                {account.accountType ? (
                  <AccountTypeMark
                    type={account.accountType}
                    label={typeLabel ?? account.accountType}
                    logoUrl={account.institutionLogoUrl}
                    institutionName={account.institutionName}
                    cashOnHand={isCashOnHandAccount(account)}
                    card={isCardAccount(account)}
                    bitcoinMark
                    btcChain={account.network}
                  />
                ) : null}
                <span
                  className={cn(
                    "min-w-0 flex-1",
                    cardTone === "light" ? "space-y-0.5" : "w-full space-y-1",
                  )}
                >
                  <span className="block truncate text-base font-semibold leading-tight text-foreground sm:text-sm">
                    {accountDisplayName(account.name)}
                  </span>
                  <AccountTypeOwnerRow
                    typeLabel={typeLabel}
                    ownerLabel={account.ownerLabel}
                    identitySubtitle={identity}
                    centered={cardTone !== "light"}
                  />
                </span>
              </label>
            );
          }

          return (
            <label
              key={account.id}
              htmlFor={optionId}
              className={cn(
                "group flex min-h-11 cursor-pointer items-center gap-3 rounded-[calc(var(--radius)*0.9)] border px-3 transition-all duration-200 sm:min-h-10",
                isSelected
                  ? "border-[var(--captain-gold)]/45 bg-[var(--captain-gold)]/8 shadow-[0_0_0_1px_color-mix(in_srgb,var(--captain-gold)_18%,transparent),0_4px_16px_var(--captain-gold-glow)]"
                  : "border-border/70 bg-[var(--surface-subtle)] hover:border-border hover:bg-card/60 hover:shadow-sm",
                disabled && "pointer-events-none opacity-60",
              )}
            >
              <input
                type="radio"
                id={optionId}
                name={id}
                value={account.id}
                checked={isSelected}
                disabled={disabled}
                className="sr-only"
                onChange={() => onChange(account.id)}
              />
              {account.accountType ? (
                <AccountTypeMark
                  type={account.accountType}
                  label={typeLabel ?? account.accountType}
                  logoUrl={account.institutionLogoUrl}
                  institutionName={account.institutionName}
                  cashOnHand={isCashOnHandAccount(account)}
                  card={isCardAccount(account)}
                  bitcoinMark
                  btcChain={account.network}
                />
              ) : null}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-medium text-foreground sm:text-sm">
                  {accountDisplayName(account.name)}
                </span>
                <AccountTypeOwnerRow
                  typeLabel={typeLabel}
                  ownerLabel={account.ownerLabel}
                  identitySubtitle={identity}
                />
              </span>
              {isSelected ? (
                <span
                  className="size-1.5 shrink-0 rounded-full bg-[var(--captain-gold)]"
                  aria-hidden
                />
              ) : null}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
