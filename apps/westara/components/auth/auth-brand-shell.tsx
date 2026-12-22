"use client";

import type { MarketingLegalOperator } from "@captain/marketing-shared";
import Link from "next/link";
import type { ReactNode } from "react";

import {
  AuthFlowBackground,
  type AuthFlowBackgroundProps,
  AuthFlowUtilities,
} from "@/components/auth/auth-flow-shell";
import { AuthMarketingSiteFooter } from "@/components/auth/auth-marketing-site-footer";
import { CaptainMark } from "@/components/captain/captain-mark";
import { Button } from "@/components/ui/button";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { useMarketingLegalHrefs } from "@/hooks/use-marketing-legal-hrefs";
import { MARKETING_PRIMARY_CTA_CLASS } from "@/lib/captain/auth/marketing-layout-shared";
import { marketingSurfaceClassName } from "@/lib/fonts";
import { cn } from "@/lib/utils";

type AuthBrandShellProps = {
  children: ReactNode;
  /**
   * Header CTA: sign-up (login page when registration open), sign-in (sign-up page),
   * or none (invite-only login / already on the right surface).
   */
  headerAction?: "sign-up" | "sign-in" | "none";
  mutedBackground?: boolean;
  className?: string;
  /**
   * Public site home — marketing origin when cutover is armed, else product `/welcome` alias.
   * Absolute URL when marketing-web owns the story.
   */
  siteHomeHref?: string;
  privacyHref?: string;
  imprintHref?: string;
  termsHref?: string;
  /** Server-resolved operator for footer plate when this legacy shell is used. */
  legalOperator?: MarketingLegalOperator;
};

/**
 * Slim auth chrome for login / sign-up / verify (legacy shell).
 * Full Product · Plans · Help nav lives on marketing-web after the monorepo split.
 * Footer is the same company plate as www / AuthMarketingPageShell.
 */
export function AuthBrandShell({
  children,
  headerAction = "none",
  mutedBackground = false,
  className,
  siteHomeHref = "/welcome",
  privacyHref,
  imprintHref,
  termsHref,
  legalOperator,
}: AuthBrandShellProps) {
  const auth = useAuthCopy();
  const clientLegal = useMarketingLegalHrefs();
  const privacy = privacyHref ?? clientLegal.privacyHref;
  const imprint = imprintHref ?? clientLegal.imprintHref;
  const terms = termsHref ?? clientLegal.termsHref;
  const backgroundProps: AuthFlowBackgroundProps = mutedBackground
    ? { className: "opacity-25 dark:opacity-20" }
    : {};
  const siteIsExternal = /^https?:\/\//i.test(siteHomeHref);

  return (
    <div
      className={cn(
        marketingSurfaceClassName,
        "relative flex min-h-screen flex-col overflow-x-hidden bg-background",
      )}
    >
      <AuthFlowBackground {...backgroundProps} />
      <header className="marketing-site-header sticky top-0 z-20">
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center gap-3 px-4 sm:h-16 sm:gap-4 sm:px-6 lg:px-12 xl:px-16">
          {siteIsExternal ? (
            <a
              href={siteHomeHref}
              className="captain-touch flex min-w-0 shrink-0 items-center gap-2.5 rounded-lg outline-offset-4"
            >
              <CaptainMark
                size={36}
                framed={false}
                className="shrink-0"
                priority
              />
              <span className="hidden truncate text-sm font-semibold tracking-tight text-foreground min-[420px]:inline sm:text-base">
                {auth.site.brandName}
              </span>
            </a>
          ) : (
            <Link
              href={siteHomeHref}
              className="captain-touch flex min-w-0 shrink-0 items-center gap-2.5 rounded-lg outline-offset-4"
            >
              <CaptainMark
                size={36}
                framed={false}
                className="shrink-0"
                priority
              />
              <span className="hidden truncate text-sm font-semibold tracking-tight text-foreground min-[420px]:inline sm:text-base">
                {auth.site.brandName}
              </span>
            </Link>
          )}

          <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <AuthFlowUtilities />
            {headerAction === "sign-up" ? (
              <Button
                className={cn(
                  MARKETING_PRIMARY_CTA_CLASS,
                  "h-9 shrink-0 px-2.5 text-xs sm:px-4 sm:text-sm",
                )}
                render={<Link href="/sign-up" />}
              >
                {auth.site.headerCta}
              </Button>
            ) : null}
            {headerAction === "sign-in" ? (
              <Button
                variant="outline"
                className="captain-touch h-9 shrink-0 px-2.5 text-xs sm:px-4 sm:text-sm"
                render={<Link href="/login" />}
              >
                {auth.site.signIn}
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      <main id="main-content" className={cn("relative z-10 flex-1", className)}>
        {children}
      </main>

      <AuthMarketingSiteFooter
        siteHomeHref={siteHomeHref}
        privacyHref={privacy}
        imprintHref={imprint}
        termsHref={terms}
        legalOperator={legalOperator}
      />
    </div>
  );
}
