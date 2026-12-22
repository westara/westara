"use client";

import type { AccountPickerOption } from "@/components/captain/account-picker";
import { cn } from "@/lib/utils";

type AccountSelectionMetaProps = {
  accounts: AccountPickerOption[];
  value: string;
  id: string;
  /** `inline` — owner only; `card` — depot summary for trade asset section. */
  variant?: "inline" | "card";
  showOwner?: boolean;
  className?: string;
};

export function accountSelectionMeta(
  accounts: AccountPickerOption[],
  value: string,
): AccountPickerOption | null {
  if (!value) return null;
  return accounts.find((account) => account.id === value) ?? null;
}

/** Subtle selected-account owner line — shared by logbook trade and cash sheets. */
export function AccountSelectionMeta({
  accounts,
  value,
  id,
  variant = "inline",
  showOwner = true,
  className,
}: AccountSelectionMetaProps) {
  const selected = accountSelectionMeta(accounts, value);
  const owner = selected?.ownerLabel?.trim();
  const name = selected?.name?.trim();

  if (variant === "card") {
    if (!name) return null;
    return (
      <div
        id={id}
        className={cn(
          "min-w-0 rounded-lg border border-border/50 bg-muted/20 px-3 py-2.5",
          className,
        )}
      >
        <p className="truncate text-sm text-foreground">
          <span className="text-muted-foreground">Depot · </span>
          {name}
        </p>
        {showOwner && owner ? (
          <p className="mt-0.5 min-w-0 truncate captain-type-meta text-muted-foreground">
            Owner ·{" "}
            <span className="text-foreground/80" translate="no">
              {owner}
            </span>
          </p>
        ) : null}
      </div>
    );
  }

  if (!owner || !showOwner) return null;

  return (
    <p
      id={id}
      className={cn(
        "mt-2 min-w-0 truncate captain-type-meta text-muted-foreground",
        className,
      )}
    >
      Owner ·{" "}
      <span className="text-foreground/80" translate="no">
        {owner}
      </span>
    </p>
  );
}
