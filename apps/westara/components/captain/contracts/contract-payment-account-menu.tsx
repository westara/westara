"use client";

import { Check, ChevronDown } from "lucide-react";
import { type ReactNode, useState } from "react";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { accountOptionLabel } from "@/lib/captain/accounts/accounts-picker-client-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { cn } from "@/lib/utils";

export function ContractPaymentAccountMenu({
  id,
  className,
  label,
  noneLabel,
  value,
  options,
  onChange,
}: {
  id: string;
  className: string;
  label: string;
  noneLabel: string;
  value: string;
  options: readonly AccountSettingsRow[];
  onChange: (accountId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((account) => account.id === value);
  const closed = selected ? accountOptionLabel(selected) : noneLabel;

  function choose(accountId: string) {
    onChange(accountId);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          className,
          "inline-flex items-center justify-between gap-2 text-left",
        )}
      >
        <span className="min-w-0 flex-1 truncate font-medium text-foreground">
          {closed}
        </span>
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground/45"
          aria-hidden
        />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="bottom"
        sideOffset={4}
        className="z-[60] max-h-60 w-[var(--anchor-width)] overflow-y-auto overscroll-y-contain p-1"
      >
        <div role="listbox" aria-label={label} className="space-y-0.5">
          <ContractPaymentAccountOption
            selected={!value}
            onSelect={() => choose("")}
          >
            {noneLabel}
          </ContractPaymentAccountOption>
          {options.map((account) => (
            <ContractPaymentAccountOption
              key={account.id}
              selected={value === account.id}
              onSelect={() => choose(account.id)}
            >
              {accountOptionLabel(account)}
            </ContractPaymentAccountOption>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ContractPaymentAccountOption({
  selected,
  onSelect,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      className={cn(
        "flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm font-medium text-foreground transition-colors",
        "hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35",
        selected && "bg-[var(--captain-gold)]/[0.06]",
      )}
      onClick={onSelect}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {selected ? (
        <Check
          className="size-3.5 shrink-0 text-[var(--captain-gold)]"
          aria-hidden
        />
      ) : null}
    </button>
  );
}
