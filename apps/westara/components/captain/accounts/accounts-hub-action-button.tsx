"use client";

import type { ComponentProps, ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type AccountsHubActionVariant =
  | "primary"
  | "secondary"
  | "tertiary"
  | "destructive";

type AccountsHubActionButtonProps = Omit<
  ComponentProps<typeof Button>,
  "variant" | "size"
> & {
  /** primary = sole gold; secondary = outline; tertiary = quiet tools; destructive = red delete */
  actionVariant?: AccountsHubActionVariant;
  /** Leading icon (fixed size column). */
  leading?: ReactNode;
  /** Trailing affordance (e.g. chevron). */
  trailing?: ReactNode;
  children: ReactNode;
};

/**
 * Uniform Konto-hub action rows — shared height, padding, icon rhythm.
 */
export function AccountsHubActionButton({
  actionVariant = "secondary",
  leading,
  trailing,
  className,
  children,
  ...props
}: AccountsHubActionButtonProps) {
  const isPrimary = actionVariant === "primary";
  const isTertiary = actionVariant === "tertiary";
  const isDestructive = actionVariant === "destructive";

  return (
    <Button
      variant={
        isPrimary
          ? "gold"
          : isDestructive
            ? "destructive"
            : isTertiary
              ? "ghost"
              : "outline"
      }
      className={cn(
        "accounts-hub-action",
        isPrimary && "accounts-hub-action--primary",
        isDestructive &&
          "accounts-hub-action--destructive captain-button-destructive",
        !isPrimary &&
          !isTertiary &&
          !isDestructive &&
          "accounts-hub-action--secondary",
        isTertiary && "accounts-hub-action--tertiary",
        className,
      )}
      {...props}
    >
      <span className="accounts-hub-action__main">
        {leading ? (
          <span className="accounts-hub-action__icon" aria-hidden>
            {leading}
          </span>
        ) : null}
        <span className="accounts-hub-action__label">{children}</span>
      </span>
      {trailing ? (
        <span className="accounts-hub-action__trail" aria-hidden>
          {trailing}
        </span>
      ) : null}
    </Button>
  );
}
