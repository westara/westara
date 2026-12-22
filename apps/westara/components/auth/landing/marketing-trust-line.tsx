"use client";

import { Lock } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

type MarketingTrustLineProps = {
  children: string;
  /** Optional deep link (e.g. /welcome#privacy or Help encryption FAQ). */
  href?: string;
  /** Visual density for hero vs auth headers vs footnotes. */
  density?: "hero" | "auth" | "footer";
  className?: string;
  /** Center when parent is text-center (auth mobile headers). */
  centered?: boolean;
};

/**
 * Calm first-sight privacy line — lock + muted copy.
 * Same sentence case everywhere (hero, auth, footer).
 */
export function MarketingTrustLine({
  children,
  href,
  density = "hero",
  className,
  centered = false,
}: MarketingTrustLineProps) {
  const isFooter = density === "footer";

  const content = (
    <>
      <Lock
        className={cn(
          "shrink-0 text-emerald-600/85 dark:text-emerald-400/80",
          isFooter ? "size-3" : "size-3.5",
        )}
        aria-hidden
      />
      <span className="text-pretty">{children}</span>
    </>
  );

  const baseClass = cn(
    "inline-flex max-w-full items-center gap-1.5 font-medium tracking-wide text-muted-foreground/90",
    density === "hero" && "text-xs sm:text-[0.8125rem]",
    density === "auth" &&
      "text-xs text-muted-foreground/85 sm:text-[0.8125rem]",
    isFooter && "text-xs text-muted-foreground/75 sm:text-sm",
    centered && "justify-center",
    className,
  );

  if (href) {
    return (
      <Link
        href={href}
        className={cn(
          baseClass,
          "captain-focus-ring rounded-md underline-offset-2 transition-colors hover:text-foreground hover:underline",
        )}
      >
        {content}
      </Link>
    );
  }

  return <p className={baseClass}>{content}</p>;
}
