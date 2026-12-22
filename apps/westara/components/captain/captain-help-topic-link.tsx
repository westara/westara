"use client";

import { HelpCircle } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

type CaptainHelpTopicLinkProps = {
  href: string;
  label: string;
  ariaLabel: string;
  className?: string;
  /** Text + icon (default) or icon-only for dense headers. */
  variant?: "text" | "icon";
};

/** Calm deep link to a Help & Learn item — matches Explain / plain-guide rhythm. */
export function CaptainHelpTopicLink({
  href,
  label,
  ariaLabel,
  className,
  variant = "text",
}: CaptainHelpTopicLinkProps) {
  return (
    <Link
      href={href}
      className={cn(
        "explain-number-link captain-touch inline-flex items-center gap-1",
        variant === "icon" && "explain-number-link--icon px-1",
        className,
      )}
      aria-label={ariaLabel}
      title={variant === "icon" ? label : undefined}
    >
      <HelpCircle className="size-3 opacity-50" aria-hidden />
      {variant === "text" ? label : null}
    </Link>
  );
}
