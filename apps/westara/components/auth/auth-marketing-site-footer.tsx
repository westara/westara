"use client";

import {
  CONTRACT_ACTION_PATHS,
  contractActionLinkLabels,
  DEFAULT_MARKETING_LEGAL_OPERATOR,
  type MarketingLegalOperator,
  marketingFooterCopyright,
  marketingFooterOperatorPlate,
} from "@captain/marketing-shared";
import Image from "next/image";
import Link from "next/link";
import { useLocale } from "next-intl";
import type { ReactNode } from "react";

import { AuthLegalLink } from "@/components/auth/auth-legal-link";
import { ProductCookieSettingsButton } from "@/components/captain/cookie-consent-bar";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { useShowsWestaraLegal } from "@/hooks/use-deployment";
import { useMarketingLegalHrefs } from "@/hooks/use-marketing-legal-hrefs";
import {
  AUTH_PRIVACY_VAULT_HELP_HREF,
  type AuthMarketingPageId,
} from "@/lib/captain/auth/auth-marketing-shared";
import { WESTARA_BRAND_ASSETS } from "@/lib/captain/brand/captain-mark-tokens";
import {
  isOssSourceLinkEnabled,
  LEGAL_FOOTER_LABELS,
  WESTARA_SOURCE_CODE_URL,
} from "@/lib/captain/legal/legal-footer-labels-shared";
import { normalizeCaptainLocale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

export type AuthMarketingSiteFooterProps = {
  activePage?: AuthMarketingPageId;
  /**
   * Product home alias (`/welcome` → www `/` or login) or absolute marketing origin.
   */
  siteHomeHref?: string;
  privacyHref?: string;
  imprintHref?: string;
  termsHref?: string;
  /**
   * Operator identity for © plate / mailto.
   * Pass from a server page via `getResolvedLegalOperator()`.
   * Client default is the catalog fallback.
   */
  legalOperator?: MarketingLegalOperator;
  /** Hide Plans/Tarife column link (auth conversion surfaces). */
  hidePlansLink?: boolean;
  className?: string;
};

function SiteHomeLink({
  href,
  className,
  children,
  "aria-label": ariaLabel,
}: {
  href: string;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
}) {
  const external = /^https?:\/\//i.test(href);
  if (external) {
    return (
      <a href={href} className={className} aria-label={ariaLabel}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={className} aria-label={ariaLabel}>
      {children}
    </Link>
  );
}

/**
 * Company-plate footer for product public/marketing chrome.
 * Parity with marketing-web `SiteFooter`: brand · Product | Legal · operator · ©.
 * Login/sign-up conversion shells omit this (legal micro-line under the form).
 * A self-hosted install shows no operator, legal or contract links.
 */
export function AuthMarketingSiteFooter({
  activePage,
  siteHomeHref = "/welcome",
  privacyHref,
  imprintHref,
  termsHref,
  legalOperator,
  hidePlansLink: hidePlansLinkProp,
  className,
}: AuthMarketingSiteFooterProps) {
  const auth = useAuthCopy();
  const locale = useLocale();
  const sourceCodeLocale = normalizeCaptainLocale(locale) ?? "en";
  const legal = useMarketingLegalHrefs();
  const showsLegal = useShowsWestaraLegal();
  const privacy = privacyHref ?? legal.privacyHref;
  const imprint = imprintHref ?? legal.imprintHref;
  const terms = termsHref ?? legal.termsHref;
  // § 356a — reachable without login from every footer.
  const contractLabels = contractActionLinkLabels(locale);
  const hidePlansLink =
    hidePlansLinkProp ??
    (activePage === "login" ||
      activePage === "sign-up" ||
      activePage === "verify" ||
      activePage === "notes");
  const pricingHref = activePage
    ? auth.pricing.hrefForPage(activePage)
    : "/plans";

  const operator = legalOperator ?? DEFAULT_MARKETING_LEGAL_OPERATOR;
  const copyright = marketingFooterCopyright(
    auth.site.footerCopyright || "© {year} Westara",
  );
  const operatorPlate = marketingFooterOperatorPlate(operator);
  const contactHref = operator.email ? `mailto:${operator.email}` : null;
  const footerNavAria = auth.site.footerAria || auth.site.navAria;
  const homeLabel =
    auth.site.footerHome || auth.site.overview || auth.site.product;

  const linkClass =
    "inline-flex min-h-11 items-center py-0.5 text-sm text-foreground/65 no-underline transition-colors hover:text-foreground hover:no-underline sm:min-h-[2.125rem]";

  return (
    <footer
      className={cn(
        "marketing-site-footer relative z-10 border-t border-border/50",
        className,
      )}
    >
      {/* Full content rail: brand left · nav right (same edges as header). */}
      <div className="marketing-page-rail py-10 sm:py-12">
        <div className="flex w-full flex-col gap-8">
          <div className="flex w-full flex-col items-start gap-8 sm:flex-row sm:items-start sm:justify-between sm:gap-10">
            <div className="marketing-site-footer-brand shrink-0">
              <SiteHomeLink
                href={siteHomeHref}
                className="marketing-site-footer-lockup text-foreground/90 outline-offset-4 transition-colors hover:text-foreground"
                aria-label={auth.site.brandName}
              >
                <span className="marketing-site-footer-mark" aria-hidden>
                  <Image
                    src={`${WESTARA_BRAND_ASSETS.mark}?v=transparent`}
                    alt=""
                    width={96}
                    height={96}
                    unoptimized
                  />
                </span>
                <span className="marketing-site-footer-name" translate="no">
                  {auth.site.brandName}
                </span>
              </SiteHomeLink>
              <p className="marketing-site-footer-tagline">
                {auth.site.footerTagline}
              </p>
            </div>

            <nav
              className="grid w-full shrink-0 grid-cols-[max-content_max-content] justify-center justify-items-start gap-x-12 gap-y-6 sm:ml-auto sm:w-auto sm:grid-cols-[auto_auto] sm:justify-start sm:gap-x-12 lg:gap-x-14"
              aria-label={footerNavAria}
            >
              <div className="flex min-w-0 flex-col items-start gap-1.5">
                <p className="text-[0.75rem] font-semibold uppercase tracking-[0.05em] text-muted-foreground sm:text-[0.6875rem]">
                  {auth.site.footerProductColumn}
                </p>
                <ul className="flex flex-col items-start gap-0">
                  <li>
                    <SiteHomeLink href={siteHomeHref} className={linkClass}>
                      {homeLabel}
                    </SiteHomeLink>
                  </li>
                  {hidePlansLink ? null : (
                    <li>
                      <Link href={pricingHref} className={linkClass}>
                        {auth.site.footerPlans}
                      </Link>
                    </li>
                  )}
                  <li>
                    <Link href="/help" className={linkClass}>
                      {auth.site.footerHelp}
                    </Link>
                  </li>
                  {showsLegal ? null : (
                    <li>
                      <Link
                        href={AUTH_PRIVACY_VAULT_HELP_HREF}
                        className={linkClass}
                      >
                        {auth.site.footerSecurity}
                      </Link>
                    </li>
                  )}
                </ul>
              </div>
              {showsLegal ? (
                <div className="flex min-w-0 flex-col items-start gap-1.5">
                  <p className="text-[0.75rem] font-semibold uppercase tracking-[0.05em] text-muted-foreground sm:text-[0.6875rem]">
                    {auth.site.footerLegalColumn}
                  </p>
                  <ul className="flex flex-col items-start gap-0">
                    <li>
                      <AuthLegalLink href={privacy} className={linkClass}>
                        {auth.site.footerPrivacy}
                      </AuthLegalLink>
                    </li>
                    <li>
                      <AuthLegalLink href={imprint} className={linkClass}>
                        {auth.site.footerImprint}
                      </AuthLegalLink>
                    </li>
                    {isOssSourceLinkEnabled() ? (
                      <li>
                        <AuthLegalLink
                          href={WESTARA_SOURCE_CODE_URL}
                          className={linkClass}
                        >
                          {LEGAL_FOOTER_LABELS[sourceCodeLocale].sourceCode}
                        </AuthLegalLink>
                      </li>
                    ) : null}
                    <li>
                      <AuthLegalLink href={terms} className={linkClass}>
                        {auth.site.footerTerms}
                      </AuthLegalLink>
                    </li>
                    <li>
                      <Link href="/kuendigen" className={linkClass}>
                        {auth.site.footerCancelContracts}
                      </Link>
                    </li>
                    <li>
                      <Link
                        href={AUTH_PRIVACY_VAULT_HELP_HREF}
                        className={linkClass}
                      >
                        {auth.site.footerSecurity}
                      </Link>
                    </li>
                    <li>
                      <Link
                        href={CONTRACT_ACTION_PATHS.withdraw}
                        className={linkClass}
                      >
                        {contractLabels.withdraw}
                      </Link>
                    </li>
                    <li>
                      <ProductCookieSettingsButton
                        label={auth.site.cookieSettings}
                        className={linkClass}
                      />
                    </li>
                  </ul>
                </div>
              ) : null}
            </nav>
          </div>

          <div className="flex w-full flex-col items-start gap-1.5 border-t border-border/45 pt-6 text-[0.8125rem] leading-snug tracking-wide text-foreground/55 sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-2 sm:gap-y-1">
            <p className="m-0">{copyright}</p>
            {showsLegal ? (
              <>
                <span className="hidden opacity-45 sm:inline" aria-hidden>
                  ·
                </span>
                <p className="m-0 text-foreground/60">{operatorPlate}</p>
              </>
            ) : null}
            {showsLegal && contactHref ? (
              <>
                <span className="hidden opacity-45 sm:inline" aria-hidden>
                  ·
                </span>
                <p className="m-0">
                  <a
                    href={contactHref}
                    className="inline-flex min-h-11 flex-wrap items-center gap-1.5 rounded-sm py-0.5 transition-colors hover:text-foreground sm:min-h-7"
                  >
                    <span>{auth.site.footerContact}</span>
                    <span className="opacity-55" aria-hidden>
                      ·
                    </span>
                    <span className="break-all">{operator.email}</span>
                  </a>
                </p>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </footer>
  );
}
