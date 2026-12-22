"use client";

import type { MarketingLegalOperator } from "@captain/marketing-shared";
import { Menu } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";

import {
  AuthFlowBackground,
  type AuthFlowBackgroundProps,
  AuthFlowUtilities,
} from "@/components/auth/auth-flow-shell";
import { AuthMarketingSiteFooter } from "@/components/auth/auth-marketing-site-footer";
import { CaptainMark } from "@/components/captain/captain-mark";
import { LanguageToggle } from "@/components/captain/language-toggle";
import { ThemeToggle } from "@/components/captain/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { useCaptainStandaloneDisplay } from "@/hooks/use-captain-standalone-display";
import type { AuthMarketingPageId } from "@/lib/captain/auth/auth-marketing-shared";
import { MARKETING_PRIMARY_CTA_CLASS } from "@/lib/captain/auth/marketing-layout-shared";
import {
  captainAuthBrandHomeHref,
  captainAuthPublicNavHref,
  resolveAuthConversionBrandHref,
} from "@/lib/captain/core/pwa-display-shared";
import { marketingSurfaceClassName } from "@/lib/fonts";
import { cn } from "@/lib/utils";

export type AuthSitePage = AuthMarketingPageId;

type AuthSiteHeaderProps = {
  activePage: AuthSitePage;
  showSignUp?: boolean;
};

type NavLink = {
  href: string;
  label: string;
  active: boolean;
};

/** Login / sign-up / verify: conversion stage (product hero + form; no full site chrome). */
function isAuthConversionPage(page: AuthSitePage) {
  return (
    page === "login" ||
    page === "sign-up" ||
    page === "verify" ||
    page === "notes"
  );
}

/**
 * Cal-style minimal chrome for login / sign-up / verify-email:
 * brand mark + Westara (top-left home) · locale + theme (top-right).
 * No Product/Plans/Help nav, no competing header CTAs, no site footer
 * (Privacy · Imprint live under the form).
 *
 * Login brand panel is slogan-only — the Kranich lives only here so we never
 * double the mark. Mobile uses this same compact lockup (panel is hidden).
 */
function AuthConversionChrome({ siteHomeHref }: { siteHomeHref?: string }) {
  const auth = useAuthCopy();
  const brandHref = resolveAuthConversionBrandHref({
    standalone: useCaptainStandaloneDisplay(),
    siteHomeHref,
  });

  return (
    <div className="auth-conversion-chrome">
      <Link
        href={brandHref}
        className="auth-conversion-chrome-brand captain-touch"
      >
        <CaptainMark
          size={44}
          framed={false}
          className="auth-conversion-chrome-mark shrink-0"
          title={auth.site.brandName}
          priority
        />
        <span className="auth-conversion-chrome-name" translate="no">
          {auth.site.brandName}
        </span>
      </Link>
      <div className="auth-conversion-chrome-utils">
        <AuthFlowUtilities compact />
      </div>
    </div>
  );
}

/**
 * Public product header — layout parity with marketing-web `SiteHeader`:
 * Mobile:  [mark · name?] …………… [theme] [menu]
 * Desktop: [mark · name]  [nav]  [theme] [locale] [Anmelden] [Kostenlos starten]
 */
export function AuthSiteHeader({
  activePage,
  showSignUp = true,
}: AuthSiteHeaderProps) {
  const auth = useAuthCopy();
  const [mobileOpen, setMobileOpen] = useState(false);
  const hidePlansNav = isAuthConversionPage(activePage);
  const standalone = useCaptainStandaloneDisplay();
  const brandHref = captainAuthBrandHomeHref(standalone);

  const navLinks: NavLink[] = standalone
    ? []
    : [
        {
          href: brandHref,
          label: auth.site.product,
          active: activePage === "welcome",
        },
        ...(hidePlansNav
          ? []
          : [
              {
                href: captainAuthPublicNavHref(false, "/plans"),
                label: auth.site.plans,
                active: activePage === "plans",
              } satisfies NavLink,
            ]),
        {
          href: captainAuthPublicNavHref(false, "/help"),
          label: auth.site.help,
          active: activePage === "help",
        },
      ];

  const isLoginPage = activePage === "login";
  const isSignUpPage = activePage === "sign-up";
  /** Same chrome on Produkt / Tarife / Hilfe — always show gold when sign-up is on. */
  const showHeaderGoldCta = showSignUp;

  return (
    <header
      className={cn(
        "marketing-site-header sticky top-0",
        mobileOpen && "z-[220]",
      )}
    >
      <div className="marketing-header-inner marketing-page-rail">
        {/* Brand — left (marketing: no left hamburger) */}
        <Link href={brandHref} className="marketing-header-brand captain-touch">
          {/* size=56 matches marketing Image 56 + .mw-brand-mark 3.5rem @ md */}
          <CaptainMark
            size={56}
            className="marketing-header-mark shrink-0"
            title={auth.site.brandName}
            priority
          />
          <span className="marketing-header-brand-name" translate="no">
            {auth.site.brandName}
          </span>
        </Link>

        {/* Nav — center from md (hidden on phones) */}
        <nav aria-label={auth.site.navAria} className="marketing-header-nav">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={link.active ? "page" : undefined}
              className="marketing-header-nav-link captain-touch"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        {/* Actions — right: theme · locale (md+) · Sign in · gold CTA (md+) · menu (mobile) */}
        <div className="marketing-header-actions">
          <ThemeToggle
            variant="icon"
            className="marketing-header-icon-btn captain-touch"
          />
          <div className="marketing-header-locale-desktop">
            <LanguageToggle variant="marketing" />
          </div>

          {/*
            Desktop CTA pair — identical on Produkt / Tarife / Hilfe:
            text Sign in + gold Get started. Phones: sheet (below).
          */}
          <div className="marketing-header-cta-cluster">
            {!isLoginPage ? (
              <Link
                href="/login"
                className="marketing-header-cta-signin captain-touch"
              >
                {auth.site.signIn}
              </Link>
            ) : null}

            {showHeaderGoldCta ? (
              isSignUpPage ? (
                <span
                  aria-current="page"
                  className="marketing-header-cta-primary marketing-header-cta-primary--static captain-touch"
                >
                  {auth.site.headerCta}
                </span>
              ) : (
                <Button
                  size="sm"
                  className={cn(
                    MARKETING_PRIMARY_CTA_CLASS,
                    "marketing-header-cta-primary captain-touch",
                  )}
                  render={<Link href="/sign-up" />}
                >
                  {auth.site.headerCta}
                </Button>
              )
            ) : null}
          </div>

          <button
            type="button"
            className="marketing-header-icon-btn marketing-header-menu-toggle captain-touch"
            aria-label={mobileOpen ? auth.site.closeMenu : auth.site.openMenu}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((open) => !open)}
          >
            <Menu className="size-[18px]" strokeWidth={1.75} aria-hidden />
          </button>
        </div>
      </div>

      {/* Mobile sheet — nav + CTAs + locale (mirrors marketing menu sheet) */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="top"
          dismiss="drag"
          showCloseButton={false}
          className="marketing-surface marketing-header-sheet gap-0 border-x-0 p-0 sm:max-w-none"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>{auth.site.brandName}</SheetTitle>
          </SheetHeader>

          <nav
            aria-label={auth.site.navAria}
            className="flex flex-col gap-0.5 px-4 pb-3 pt-2"
          >
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={link.active ? "page" : undefined}
                className={cn(
                  "captain-touch rounded-lg px-3 py-3 text-base font-medium",
                  link.active
                    ? "bg-muted/50 text-foreground"
                    : "text-muted-foreground hover:bg-muted/40 hover:text-foreground",
                )}
                onClick={() => setMobileOpen(false)}
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="border-t border-border/50 px-4 py-3">
            <LanguageToggle variant="marketing" className="w-full" />
          </div>

          <div className="flex flex-col gap-2 border-t border-border/50 px-4 py-4">
            {showSignUp && !isSignUpPage ? (
              <Button
                className={cn(MARKETING_PRIMARY_CTA_CLASS, "h-11 w-full")}
                render={<Link href="/sign-up" />}
                onClick={() => setMobileOpen(false)}
              >
                {auth.site.headerCta}
              </Button>
            ) : null}
            {showSignUp && isSignUpPage ? (
              <span className="captain-touch flex h-11 w-full cursor-default items-center justify-center rounded-lg border border-[var(--captain-gold)]/30 bg-[var(--captain-gold)]/15 text-sm font-semibold text-[var(--captain-gold-dim)]">
                {auth.site.headerCta}
              </span>
            ) : null}
            {!isLoginPage ? (
              <Button
                variant="outline"
                className="captain-touch h-11 w-full"
                render={<Link href="/login" />}
                onClick={() => setMobileOpen(false)}
              >
                {auth.site.signIn}
              </Button>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}

type AuthSiteFooterProps = {
  activePage: AuthSitePage;
  legalOperator?: MarketingLegalOperator;
};

/** @see AuthMarketingSiteFooter — company plate (www parity). */
export function AuthSiteFooter({
  activePage,
  legalOperator,
}: AuthSiteFooterProps) {
  return (
    <AuthMarketingSiteFooter
      activePage={activePage}
      legalOperator={legalOperator}
    />
  );
}

type AuthMarketingPageShellProps = {
  children: ReactNode;
  activePage: AuthSitePage;
  showSignUp?: boolean;
  /**
   * Welcome/plans: softer atmosphere wash. Conversion trio (login/sign-up/verify)
   * already uses brand-panel atmosphere only — this prop is ignored there.
   */
  mutedBackground?: boolean;
  /** Env-resolved operator for the company plate (server pages pass this). */
  legalOperator?: MarketingLegalOperator;
  /** Server-resolved public home — PWA login stays on /login?source=pwa. */
  siteHomeHref?: string;
  className?: string;
};

export function AuthMarketingPageShell({
  children,
  activePage,
  showSignUp = true,
  mutedBackground = false,
  legalOperator,
  siteHomeHref,
  className,
}: AuthMarketingPageShellProps) {
  const isAuthStage = isAuthConversionPage(activePage);
  /** Clean Light atmosphere outside conversion split (welcome/plans/help). */
  const showPageAtmosphere = !isAuthStage;
  /**
   * Welcome: hero-only keylight so lower acts own stage contrast.
   * Plans/help: full soft wash (or muted when requested).
   */
  const backgroundProps: AuthFlowBackgroundProps | null = showPageAtmosphere
    ? mutedBackground
      ? { className: "auth-flow-atmosphere--muted" }
      : activePage === "welcome"
        ? { className: "auth-flow-atmosphere--hero-only" }
        : {}
    : null;

  return (
    <div
      className={cn(
        marketingSurfaceClassName,
        "relative flex min-h-screen flex-col overflow-x-hidden bg-background",
        /* Login/sign-up: lock to viewport — no page scroll from header+footer stack */
        isAuthStage && "h-dvh max-h-dvh min-h-0 overflow-hidden",
      )}
    >
      {backgroundProps ? <AuthFlowBackground {...backgroundProps} /> : null}
      {isAuthStage ? (
        <AuthConversionChrome siteHomeHref={siteHomeHref} />
      ) : (
        <AuthSiteHeader activePage={activePage} showSignUp={showSignUp} />
      )}
      <main
        id="main-content"
        className={cn(
          "relative z-10 flex flex-1 flex-col",
          isAuthStage && "min-h-0 overflow-hidden",
          className,
        )}
      >
        {children}
      </main>
      {/* Tall site footer fights the split layout — legal lives under the form on auth. */}
      {isAuthStage ? null : (
        <AuthSiteFooter activePage={activePage} legalOperator={legalOperator} />
      )}
    </div>
  );
}
