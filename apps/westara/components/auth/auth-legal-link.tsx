"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

const linkClass = "underline-offset-2 hover:text-foreground hover:underline";

const FALLBACK_NEW_TAB_HINT = "Opens in a new tab";

function isExternalHref(href: string): boolean {
  return /^https?:\/\//i.test(href);
}

/**
 * Legal / marketing link.
 * Absolute www URLs open in a new tab (product stays put; mode/lang via handoff query).
 * Same-origin paths use Next Link (in-app help, relative stubs).
 */
export function AuthLegalLink({
  href,
  children,
  className,
  newTabHint,
}: {
  href: string;
  children: ReactNode;
  className?: string;
  /** Screen-reader hint for external targets; defaults to auth.site i18n. */
  newTabHint?: string;
}) {
  const t = useTranslations("auth.site");
  let resolvedHint = newTabHint;
  if (!resolvedHint) {
    try {
      if (typeof t.has === "function" && t.has("legalLinksNewTabHint")) {
        const value = t("legalLinksNewTabHint");
        if (typeof value === "string" && value.length > 0) {
          resolvedHint = value;
        }
      }
    } catch {
      /* missing catalog / funnel-only locale */
    }
    resolvedHint = resolvedHint || FALLBACK_NEW_TAB_HINT;
  }

  if (isExternalHref(href)) {
    return (
      <a
        href={href}
        className={cn(linkClass, className)}
        target="_blank"
        rel="noopener noreferrer"
      >
        {children}
        <span className="sr-only"> ({resolvedHint})</span>
      </a>
    );
  }
  return (
    <Link href={href} className={cn(linkClass, className)}>
      {children}
    </Link>
  );
}
