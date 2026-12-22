"use client";

import { Check } from "lucide-react";
import type { Ref } from "react";
import { BitcoinChainMark } from "@/components/captain/holdings/bitcoin-chain-mark";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import type { BtcWalletChain } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import { cn } from "@/lib/utils";

type BtcWalletChainFieldProps = {
  formId: string;
  /** Empty until the captain picks. Edit of a legacy wallet arrives as bitcoin. */
  value: "" | BtcWalletChain;
  /** Activity, a zpub, or Actuals — the book symbol must not change. */
  locked: boolean;
  disabled?: boolean;
  listRef?: Ref<HTMLDivElement>;
  onChange: (next: BtcWalletChain) => void;
};

const ROW_FOCUS =
  "has-[:focus-visible]:shadow-[0_0_0_2px_var(--background),0_0_0_4px_color-mix(in_srgb,var(--captain-gold)_30%,transparent)]";

/**
 * SHA-256 or BLAKE2b for a btc_wallet. Same row language as the type list.
 * The choice is the indexer and the price. There is no second picker later.
 */
export function BtcWalletChainField({
  formId,
  value,
  locked,
  disabled = false,
  listRef,
  onChange,
}: BtcWalletChainFieldProps) {
  const copy = useAccountsCopy();
  const labelId = `${formId}-chain-label`;
  const hintId = `${formId}-chain-hint`;
  const rows: {
    value: BtcWalletChain;
    title: string;
    meta: string;
    line: string;
  }[] = [
    {
      value: "bitcoin",
      title: copy.form.fields.chainBitcoinTitle,
      meta: copy.form.fields.chainBitcoinMeta,
      line: copy.form.fields.chainBitcoinLine,
    },
    {
      value: "xbt",
      title: copy.form.fields.chainXbtTitle,
      meta: copy.form.fields.chainXbtMeta,
      line: copy.form.fields.chainXbtLine,
    },
  ];

  return (
    <div className="space-y-2">
      <p id={labelId} className="text-sm leading-none font-medium">
        {copy.form.fields.chain}
      </p>
      <div
        ref={listRef}
        role="radiogroup"
        aria-labelledby={labelId}
        aria-describedby={locked ? hintId : undefined}
        aria-required="true"
        data-testid="btc-wallet-chain"
        className="divide-y divide-border/60 border-y border-border/60"
      >
        {rows.map((row) => {
          const selected = value === row.value;
          const rowDisabled = disabled || locked;
          return (
            <label
              key={row.value}
              className={cn(
                "flex min-h-14 items-center gap-3 py-2.5",
                ROW_FOCUS,
                rowDisabled ? "cursor-default" : "cursor-pointer",
                locked && value !== "" && !selected && "opacity-60",
              )}
            >
              <input
                type="radio"
                name={`${formId}-chain`}
                value={row.value}
                checked={selected}
                disabled={rowDisabled}
                onChange={() => {
                  if (!rowDisabled) onChange(row.value);
                }}
                className="sr-only"
              />
              <BitcoinChainMark
                lines={row.value === "xbt" ? 2 : 1}
                label={row.title}
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-base leading-tight font-semibold tracking-tight sm:text-sm">
                    {row.title}
                  </span>
                  <span className="captain-type-meta text-muted-foreground">
                    {row.meta}
                  </span>
                </span>
                <span className="captain-type-meta mt-0.5 block text-muted-foreground">
                  {row.line}
                </span>
              </span>
              <Check
                className={cn(
                  "size-4 shrink-0 text-[var(--captain-gold)]",
                  !selected && "invisible",
                )}
                aria-hidden
              />
            </label>
          );
        })}
      </div>
      {locked ? (
        <p
          id={hintId}
          className="captain-type-meta leading-snug text-muted-foreground"
        >
          {copy.form.fields.chainLocked}
        </p>
      ) : null}
    </div>
  );
}
