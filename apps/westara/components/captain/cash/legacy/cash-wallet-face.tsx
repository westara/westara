"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { cn } from "@/lib/utils";

/** Signed amount with a typographic minus and a space ("− 35,00 €"). */
export function formatCashSigned(
  value: number,
  money: (n: number) => string,
): string {
  if (value < 0) return `\u2212 ${money(Math.abs(value))}`;
  return money(value);
}

type CashWalletFaceProps = {
  balance: number;
  label?: string;
  /** Optional affordance in the face, e.g. "Alles ansehen ›". */
  trailing?: ReactNode;
  className?: string;
};

/**
 * Calla's Portemonnaie: navy leather face, dashed gold stitch, lighter fold
 * band, strap tab with a gold snap, banknote edge peeking from the top.
 */
export function CashWalletFace({
  balance,
  label,
  trailing,
  className,
}: CashWalletFaceProps) {
  const t = useTranslations("cash");
  const { money } = useFormatBaseMoney();
  return (
    <div
      className={cn("relative pt-3", className)}
      data-cash-wallet-face
      data-negative={balance < 0 ? "true" : undefined}
    >
      <span
        aria-hidden
        className="absolute left-6 top-0 h-6 w-24 rounded-t-sm bg-[#C9D8C0] dark:bg-[#5E7457]"
      />
      <span
        aria-hidden
        className="absolute left-32 top-1 size-6 rounded-full bg-[#D4AF6A]"
      />
      <div className="relative overflow-hidden rounded-2xl bg-[#1B2A4A] text-[#F3EEE3] shadow-md dark:bg-[#0A1120]">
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
          <div className="flex items-center justify-between gap-3 text-sm">
            <span>{label ?? t("page.wallet")}</span>
            {trailing}
          </div>
          <span className="font-mono text-3xl font-semibold tabular-nums">
            {formatCashSigned(balance, money)}
          </span>
        </div>
      </div>
    </div>
  );
}
