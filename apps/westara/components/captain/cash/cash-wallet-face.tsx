"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { cn } from "@/lib/utils";

/**
 * Signed amount with a typographic minus and no space ("−35,00 €"), the
 * same as COPY.json and the mock. `money` may already carry its own sign.
 */
export function formatCashSigned(
  value: number,
  money: (n: number) => string,
): string {
  if (value < 0) {
    const plain = money(Math.abs(value)).replace(/^[\s\u2212-]+/, "");
    return `\u2212${plain}`;
  }
  return money(value);
}

type CashWalletFaceProps = {
  balance: number;
  label?: string;
  /** Account name under the title. Omit when it repeats the title. */
  accountName?: string;
  /** Optional affordance in the face, e.g. "Alles ansehen ›". */
  trailing?: ReactNode;
  className?: string;
  /** Visible caption at the bottom-right. With onSpend, the face is the button. */
  spendLabel?: string;
  onSpend?: () => void;
};

/**
 * A note and a coin tucked into the wallet. Most of each shape stays visible
 * so the note reads as paper with a stripe and the coin as a rimmed disc.
 */
function CashWalletPocket() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 h-12"
    >
      <span className="absolute top-0 left-4 block h-12 w-24 origin-bottom-left -rotate-3 rounded-sm border border-[#8A9A62] bg-[#F4F6EC] shadow-sm dark:border-[#C5D4A8] dark:bg-[#E4EBD4]">
        <span className="absolute inset-y-0.5 left-0.5 w-2 rounded-sm bg-[#6E9A62]" />
        <span className="absolute top-1.5 left-4 size-5 rounded-full border border-[#8A9A62]" />
        <span className="absolute top-6 right-2 h-px w-7 bg-[#8A9A62]" />
        <span className="absolute top-8 right-2 h-px w-5 bg-[#8A9A62]/70" />
        <span className="absolute top-1.5 right-2 font-mono text-xs leading-none text-[#5E7348]">
          €
        </span>
      </span>
      <span className="absolute top-3 left-32 flex size-9 items-center justify-center rounded-full bg-[#C4A15A] shadow-sm">
        <span className="flex size-7 items-center justify-center rounded-full border border-[#8C6B2E] bg-[#E8C56A] font-mono text-xs leading-none text-[#6E5220]">
          €
        </span>
      </span>
    </div>
  );
}

/**
 * Portemonnaie: navy leather face, dashed gold stitch, lighter fold
 * band, strap tab with a gold snap, a note and a coin peeking from the top.
 */
export function CashWalletFace({
  balance,
  label,
  accountName,
  trailing,
  className,
  spendLabel,
  onSpend,
}: CashWalletFaceProps) {
  const t = useTranslations("cash");
  const { money } = useFormatBaseMoney();
  const interactive = spendLabel != null && onSpend != null && balance > 0;
  const face = (
    <>
      <CashWalletPocket />
      <div
        className={cn(
          "relative overflow-hidden rounded-2xl bg-[#1B2A4A] text-[#F3EEE3] shadow-md dark:bg-[#0A1120]",
          interactive &&
            "group-hover:bg-[#1e3358] dark:group-hover:bg-[#121C33]",
        )}
      >
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-5 bg-[#22335A] shadow-sm dark:bg-[#121C33]"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-2 rounded-xl border border-dashed border-[#9C7028] dark:border-[#D4AF6A]"
        />
        <span
          aria-hidden
          className="absolute right-0 top-1/2 flex h-10 w-8 -translate-y-1/2 items-center justify-start rounded-l-lg bg-[#22335A] pl-2 dark:bg-[#121C33]"
        >
          <span className="size-3 rounded-full bg-[#D4AF6A]" />
        </span>
        <div className="relative flex flex-col gap-2 px-5 pb-5 pt-7 pr-12">
          <div className="flex items-start justify-between gap-3 text-sm">
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{label ?? t("walletLabel")}</span>
              {accountName ? (
                <span className="captain-type-meta truncate text-[#F3EEE3]/75">
                  {accountName}
                </span>
              ) : null}
            </span>
            {trailing}
          </div>
          <span className="block min-w-0 truncate text-3xl font-semibold">
            <FormattedAmount
              text={formatCashSigned(balance, money)}
              surface="hero"
              zero="figure"
            />
          </span>
          {interactive ? (
            <span
              className="flex items-center justify-end gap-1 text-sm font-semibold text-[#D4AF6A]"
              data-cash-spend-label
            >
              {spendLabel}
              <span aria-hidden>→</span>
            </span>
          ) : null}
        </div>
      </div>
    </>
  );

  if (interactive) {
    return (
      <button
        type="button"
        className={cn(
          "group relative block w-full cursor-pointer pt-10 text-left captain-focus-ring transition-transform duration-200 active:scale-[0.98] motion-reduce:active:scale-100",
          className,
        )}
        data-cash-wallet-face
        data-cash-spend
        onClick={onSpend}
      >
        {face}
      </button>
    );
  }

  return (
    <div
      className={cn("relative pt-10", className)}
      data-cash-wallet-face
      data-negative={balance < 0 ? "true" : undefined}
    >
      {face}
    </div>
  );
}
