"use client";

import type { MouseEvent } from "react";

import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { cn } from "@/lib/utils";

type AccountAisRelinkButtonProps = {
  accountName: string;
  className?: string;
  onClick: () => void;
};

/** Quiet list/hub control — opens Zuweisen on the leftover live login. */
export function AccountAisRelinkButton({
  accountName,
  className,
  onClick,
}: AccountAisRelinkButtonProps) {
  const copy = useBankAisCopy();

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    onClick();
  }

  return (
    <button
      type="button"
      data-account-row-interactive
      className={cn(
        "captain-focus-ring captain-type-meta shrink-0 font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline",
        className,
      )}
      aria-label={`${copy.relinkCta} · ${accountName}`}
      onClick={handleClick}
    >
      {copy.relinkCta}
    </button>
  );
}
