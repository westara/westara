"use client";

import { sitePaletteCss, WEBSITE_PALETTE } from "@captain/brand-shared";
import { ArrowRight, Check, Lock } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef } from "react";
import { AuthFlowUtilities } from "@/components/auth/auth-flow-shell";
import { AuthLegalLink } from "@/components/auth/auth-legal-link";
import { authStageDisplayFont } from "@/components/auth/auth-stage-font";
import { CaptainMark } from "@/components/captain/captain-mark";
import { ContractActionInlineLinks } from "@/components/legal/contract-action-links";

import { useAuthCopy } from "@/hooks/use-auth-copy";
import { useCaptainStandaloneDisplay } from "@/hooks/use-captain-standalone-display";
import { useShowsWestaraLegal } from "@/hooks/use-deployment";
import { useMarketingLegalHrefs } from "@/hooks/use-marketing-legal-hrefs";
import { resolveAuthConversionBrandHref } from "@/lib/captain/core/pwa-display-shared";
import {
  isOssSourceLinkEnabled,
  LEGAL_FOOTER_LABELS,
  WESTARA_SOURCE_CODE_URL,
} from "@/lib/captain/legal/legal-footer-labels-shared";
import { normalizeCaptainLocale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

import "./auth-stage.css";

/** Website palette on the page's body, so the cookie choice inherits it too. */
const STAGE_PALETTE_CSS = sitePaletteCss(WEBSITE_PALETTE, {
  selector: "body:has(.auth-stage)",
  darkSelector: "html.dark body:has(.auth-stage)",
  followSystem: false,
});

/** Same figure as the website's sample screens. */
const SAMPLE_NET_WORTH = "107.257\u00a0€";

export const stageEmphasis = {
  em: (chunks: ReactNode) => <em>{chunks}</em>,
};

type AuthStageProps = {
  children: ReactNode;
  /**
   * Days of free Solo a new account gets. Shows the offer beside the form.
   * Omit it (login, invites, trial switched off) for the plain brand panel.
   */
  trialDays?: number;
  siteHomeHref?: string;
  privacyHref?: string;
  /** The form already links terms and privacy in a sentence. */
  termsInForm?: boolean;
};

/**
 * Frame for every signed-out account screen (design B): brand and offer beside
 * the form on wide screens, a short header above it on phones.
 */
export function AuthStage({
  children,
  trialDays = 0,
  siteHomeHref,
  privacyHref,
  termsInForm = false,
}: AuthStageProps) {
  const auth = useAuthCopy();
  const brandHref = resolveAuthConversionBrandHref({
    standalone: useCaptainStandaloneDisplay(),
    siteHomeHref,
  });

  return (
    <div className={cn("auth-stage", authStageDisplayFont.variable)}>
      <style>{STAGE_PALETTE_CSS}</style>
      <header className="auth-stage__bar">
        <Link href={brandHref} className="auth-stage__brand" translate="no">
          <span aria-hidden>
            <CaptainMark size={40} title="" priority />
          </span>
          {auth.site.brandName}
        </Link>
        <AuthFlowUtilities compact className="auth-stage__tools" />
      </header>
      {trialDays > 0 ? <OfferPanel days={trialDays} /> : <BrandPanel />}
      <main id="main-content" className="auth-stage__form">
        <div className="auth-stage__inner">
          {children}
          <StageLegal privacyHref={privacyHref} termsInForm={termsInForm} />
        </div>
      </main>
    </div>
  );
}

function OfferPanel({ days }: { days: number }) {
  const t = useTranslations("auth.stage.offer");
  const steps = [
    { icon: Check, title: t("todayTitle"), body: t("todayBody") },
    { icon: ArrowRight, title: t("endTitle", { days }), body: t("endBody") },
    { icon: Lock, title: t("anytimeTitle"), body: t("anytimeBody") },
  ];
  return (
    <aside className="auth-stage__panel" aria-label={t("aria")}>
      <div className="auth-stage__panel-inner">
        <p className="auth-stage__headline">
          {t.rich("headline", { ...stageEmphasis, days })}
        </p>
        <p className="auth-stage__lead">{t("lead")}</p>
        <ul className="auth-stage__timeline">
          {steps.map(({ icon: Icon, title, body }) => (
            <li key={title}>
              <span className="auth-stage__dot" aria-hidden>
                <Icon className="size-3.5" strokeWidth={2.5} />
              </span>
              <div>
                <strong>{title}</strong>
                <span className="auth-stage__step">{body}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}

function BrandPanel() {
  const t = useTranslations("auth.stage.brand");
  return (
    <aside className="auth-stage__panel" aria-label={t("aria")}>
      <div className="auth-stage__panel-inner">
        <p className="auth-stage__headline">
          {t.rich("headline", stageEmphasis)}
        </p>
        <p className="auth-stage__lead">{t("lead")}</p>
        <div className="auth-stage__worth">
          <p className="auth-stage__worth-meta">
            <span>{t("netWorth")}</span>
            <span>{t("sample")}</span>
          </p>
          <span className="auth-stage__worth-value">{SAMPLE_NET_WORTH}</span>
          <svg viewBox="0 0 300 74" preserveAspectRatio="none" aria-hidden>
            <path
              vectorEffect="non-scaling-stroke"
              d="M0 64C24 60 34 62 54 54S92 58 112 46s34 2 56-10 36 0 56-12 30-2 44-12 20-6 32-10"
            />
          </svg>
        </div>
      </div>
    </aside>
  );
}

/** § 312k and § 356a links stay on every account screen of the hosted app. */
function StageLegal({
  privacyHref,
  termsInForm,
}: {
  privacyHref?: string;
  termsInForm: boolean;
}) {
  const auth = useAuthCopy();
  const locale = normalizeCaptainLocale(useLocale()) ?? "en";
  const legal = useMarketingLegalHrefs();
  const showsLegal = useShowsWestaraLegal();
  if (!showsLegal) return null;
  return (
    <p className="auth-stage__legal">
      {termsInForm ? null : (
        <>
          <AuthLegalLink href={privacyHref ?? legal.privacyHref}>
            {auth.site.footerPrivacy}
          </AuthLegalLink>
          {" · "}
          <AuthLegalLink href={legal.termsHref}>
            {auth.site.footerTerms}
          </AuthLegalLink>
          {" · "}
        </>
      )}
      <AuthLegalLink href={legal.imprintHref}>
        {auth.site.footerImprint}
      </AuthLegalLink>
      {isOssSourceLinkEnabled() ? (
        <>
          {" · "}
          <AuthLegalLink href={WESTARA_SOURCE_CODE_URL}>
            {LEGAL_FOOTER_LABELS[locale].sourceCode}
          </AuthLegalLink>
        </>
      ) : null}
      <ContractActionInlineLinks />
    </p>
  );
}

/** Title and one line. `focusOnMount` announces a step that replaced a form. */
export function AuthStageHeader({
  title,
  sub,
  focusOnMount = false,
}: {
  title: ReactNode;
  sub?: ReactNode;
  focusOnMount?: boolean;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusOnMount) ref.current?.focus({ preventScroll: true });
  }, [focusOnMount]);
  return (
    <>
      <h1 ref={ref} tabIndex={-1} className="auth-stage__title">
        {title}
      </h1>
      {sub ? <p className="auth-stage__sub">{sub}</p> : null}
    </>
  );
}

export function AuthStageNote({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: "info" | "error" | "done";
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "auth-stage__note",
        tone === "error" && "auth-stage__note--error",
        tone === "done" && "auth-stage__note--done",
      )}
    >
      {children}
    </div>
  );
}
