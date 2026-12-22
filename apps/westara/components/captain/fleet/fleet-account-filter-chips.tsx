"use client";

import { Layers } from "lucide-react";
import { useTranslations } from "next-intl";
import type { AccountFilterOption } from "@/components/captain/account-filter-chips";
import { AccountTypeGlyph } from "@/components/captain/accounts/account-type-mark";
import { Button } from "@/components/ui/button";
import {
  ACCOUNT_FILTER_CHIPS_FIELDSET_CLASS,
  accountFilterChipClass,
  accountFilterChipCountClass,
} from "@/lib/captain/core/account-filter-chip-shared";
import {
  isMultiFilterOptionChecked,
  toggleMultiFilterValue,
} from "@/lib/captain/core/multi-filter-shared";
import { cn } from "@/lib/utils";

type FleetAccountFilterChipsProps = {
  accounts: AccountFilterOption[];
  selected: string[];
  onChange: (accountIds: string[]) => void;
  totalCount?: number;
  className?: string;
};

export function FleetAccountFilterChips({
  accounts,
  selected,
  onChange,
  totalCount,
  className,
}: FleetAccountFilterChipsProps) {
  const t = useTranslations("common.filters");

  if (accounts.length === 0) return null;

  const allIds = accounts.map((account) => account.id);
  const allActive = selected.length === 0;

  return (
    <fieldset className={cn(ACCOUNT_FILTER_CHIPS_FIELDSET_CLASS, className)}>
      <legend className="sr-only">{t("filterByAccount")}</legend>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-active={allActive ? "true" : undefined}
        aria-pressed={allActive}
        className={accountFilterChipClass(allActive, "gap-1.5")}
        onClick={() => onChange([])}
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
        const active = isMultiFilterOptionChecked(selected, account.id);
        return (
          <Button
            key={account.id}
            type="button"
            variant="ghost"
            size="sm"
            data-active={active ? "true" : undefined}
            aria-pressed={active}
            className={accountFilterChipClass(active, "gap-1.5")}
            onClick={() =>
              onChange(toggleMultiFilterValue(selected, account.id, allIds))
            }
          >
            <AccountTypeGlyph type={account.accountType} muted={!active} />
            <span className="truncate">{account.name}</span>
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
