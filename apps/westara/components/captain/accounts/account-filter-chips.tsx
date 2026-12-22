"use client";

import { Layers } from "lucide-react";
import { useTranslations } from "next-intl";
import { AccountTypeGlyph } from "@/components/captain/accounts/account-type-mark";
import { Button } from "@/components/ui/button";
import { useAccountDisplayName } from "@/hooks/use-account-display-name";
import {
  ACCOUNT_FILTER_CHIPS_FIELDSET_CLASS,
  accountFilterChipClass,
  accountFilterChipCountClass,
} from "@/lib/captain/core/account-filter-chip-shared";
import { cn } from "@/lib/utils";

export type AccountFilterOption = {
  id: string;
  name: string;
  color: string | null;
  /** When set, chips show the muted type glyph. */
  accountType?: string | null;
  count?: number;
};

type AccountFilterChipsProps = {
  accounts: AccountFilterOption[];
  value: string;
  onChange: (accountId: string) => void;
  totalCount?: number;
  className?: string;
};

export function AccountFilterChips({
  accounts,
  value,
  onChange,
  totalCount,
  className,
}: AccountFilterChipsProps) {
  const t = useTranslations("common.filters");
  const accountDisplayName = useAccountDisplayName();

  if (accounts.length === 0) return null;

  const allActive = value === "all";

  return (
    <fieldset className={cn(ACCOUNT_FILTER_CHIPS_FIELDSET_CLASS, className)}>
      <legend className="sr-only">{t("filterByAccount")}</legend>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-active={allActive ? "true" : undefined}
        aria-pressed={allActive}
        className={accountFilterChipClass(
          allActive,
          "captain-touch h-11 min-h-11 gap-1.5 sm:h-8 sm:min-h-8",
        )}
        onClick={() => onChange("all")}
      >
        <Layers
          className={cn(
            "size-4 shrink-0",
            allActive ? "text-muted-foreground" : "text-muted-foreground/45",
          )}
          aria-hidden
        />
        {t("allAccounts")}
        {totalCount != null ? (
          <span className={accountFilterChipCountClass(allActive)}>
            {totalCount}
          </span>
        ) : null}
      </Button>
      {accounts.map((account) => {
        const active = value === account.id;
        return (
          <Button
            key={account.id}
            type="button"
            variant="ghost"
            size="sm"
            data-active={active ? "true" : undefined}
            aria-pressed={active}
            className={accountFilterChipClass(
              active,
              "captain-touch h-11 min-h-11 gap-1.5 sm:h-8 sm:min-h-8",
            )}
            onClick={() => onChange(account.id)}
          >
            <AccountTypeGlyph type={account.accountType} muted={!active} />
            <span className="truncate">{accountDisplayName(account.name)}</span>
            {account.count != null ? (
              <span className={accountFilterChipCountClass(active)}>
                {account.count}
              </span>
            ) : null}
          </Button>
        );
      })}
    </fieldset>
  );
}
