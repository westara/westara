"use client";

import { sitePaletteCss, WEBSITE_PALETTE } from "@captain/brand-shared";
import { ArrowRight, Check, KeyRound, Lock, Plug, Shield } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef } from "react";
import { AuthEarlyInput } from "@/components/auth/auth-early-input";
import { AuthFlowUtilities } from "@/components/auth/auth-flow-shell";
import { AuthLegalLink } from "@/components/auth/auth-legal-link";
import { stageEmphasis } from "@/components/auth/auth-stage-emphasis";
import { authStageDisplayFont } from "@/components/auth/auth-stage-font";
import { CaptainMark } from "@/components/captain/captain-mark";
import { ContractActionInlineLinks } from "@/components/legal/contract-action-links";

import { useAuthCopy } from "@/hooks/use-auth-copy";
import { useCaptainStandaloneDisplay } from "@/hooks/use-captain-standalone-display";
import { useShowsWestaraLegal } from "@/hooks/use-deployment";
import { useMarketingLegalHrefs } from "@/hooks/use-marketing-legal-hrefs";
import type { AuthPanelVariant } from "@/lib/auth/auth-panel-variant-shared";
import { resolveAuthConversionBrandHref } from "@/lib/captain/core/pwa-display-shared";
import {
  isOssSourceLinkEnabled,
  LEGAL_FOOTER_LABELS,
  WESTARA_SOURCE_CODE_URL,
} from "@/lib/captain/legal/legal-footer-labels-shared";
import { SPLASH_MARK_SRC } from "@/lib/captain/splash/splash-mark-shared";
import { normalizeCaptainLocale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";
import { useOptionalDeploymentRuntime } from "@/providers/deployment-provider";

import "./site-action.css";
import "./auth-stage.css";
import "./auth-stage-calm.css";

/** Website palette on the page's body, so the cookie choice inherits it too. */
const STAGE_PALETTE_CSS = sitePaletteCss(WEBSITE_PALETTE, {
  selector: "body:has(.auth-stage)",
  darkSelector: "html.dark body:has(.auth-stage)",
  followSystem: false,
});

export { stageEmphasis };

type AuthStageProps = {
  children: ReactNode;
  /**
   * Days of free Solo a new account gets. Shows the offer beside the form.
   * Omit it (login, invites, trial switched off) for the plain brand panel.
   */
  trialDays?: number;
  /**
   * Explicit left-panel variant resolved server-side from deployment mode and
   * entry context (`signupOffer` | `aiClient` | `selfHosted` | `brand`).
   */
  panelVariant?: AuthPanelVariant;
  siteHomeHref?: string;
  privacyHref?: string;
  /** The form already links terms and privacy in a sentence. */
  termsInForm?: boolean;
  /**
   * Compact phone cap heading (<900px): shows this single title inside the
   * dark cacao cap instead of the desktop marketing hero + duplicate card H1.
   */
  phoneTitle?: ReactNode;
  /** Optional quiet supporting line under `phoneTitle` inside the phone cap. */
  phoneSub?: ReactNode;
};

/**
 * Frame for every signed-out account screen (design B): brand and offer beside
 * the form on wide screens, a short header above it on phones.
 */
export function AuthStage({
  children,
  trialDays = 0,
  panelVariant,
  siteHomeHref,
  privacyHref,
  termsInForm = false,
  phoneTitle,
  phoneSub,
}: AuthStageProps) {
  const auth = useAuthCopy();
  const calm = useOptionalDeploymentRuntime()?.calmOnboardingEnabled === true;
  const brandHref = resolveAuthConversionBrandHref({
    standalone: useCaptainStandaloneDisplay(),
    siteHomeHref,
  });
  const resolvedVariant: AuthPanelVariant =
    panelVariant ?? (trialDays > 0 ? "signupOffer" : "brand");

  // The app opens with its splash. Have the crane here before it is needed.
  useEffect(() => {
    const mark = new window.Image();
    mark.fetchPriority = "low";
    mark.src = SPLASH_MARK_SRC;
  }, []);

  const usesCap = phoneTitle != null && resolvedVariant === "brand";

  return (
    <div
      className={cn(
        "auth-stage",
        usesCap && "auth-stage--phone-cap",
        authStageDisplayFont.variable,
      )}
      data-calm={calm || undefined}
      data-panel-variant={resolvedVariant}
    >
      <style>{STAGE_PALETTE_CSS}</style>
      <AuthEarlyInput />
      <header className="auth-stage__bar">
        <Link href={brandHref} className="auth-stage__brand" translate="no">
          <span aria-hidden className="flex">
            <CaptainMark size={40} title="" priority />
          </span>
          <span className="captain-wordmark">{auth.site.brandName}</span>
        </Link>
        <AuthFlowUtilities compact globe={calm} className="auth-stage__tools" />
      </header>
      {resolvedVariant === "signupOffer" ? (
        <OfferPanel days={trialDays > 0 ? trialDays : 34} />
      ) : resolvedVariant === "aiClient" ? (
        <AiClientPanel days={trialDays > 0 ? trialDays : 34} />
      ) : resolvedVariant === "selfHosted" ? (
        <SelfHostedPanel />
      ) : (
        <BrandPanel phoneTitle={phoneTitle} phoneSub={phoneSub} />
      )}
      <main id="main-content" className="auth-stage__form">
        <div className="auth-stage__inner">{children}</div>
        <div className="auth-stage__foot">
          <StageLegal privacyHref={privacyHref} termsInForm={termsInForm} />
        </div>
      </main>
    </div>
  );
}

type TimelineStep = {
  icon: typeof Check;
  label: string;
  title: string;
  body: string;
};

function AuthStageTimeline({ steps }: { steps: readonly TimelineStep[] }) {
  return (
    <ol className="auth-stage__timeline">
      {steps.map(({ icon: Icon, label, title, body }) => (
        <li key={title}>
          <span className="auth-stage__dot" aria-hidden="true">
            <Icon className="size-3.5" strokeWidth={2.25} />
          </span>
          <div>
            <span className="auth-stage__step-label">{label}</span>
            <strong className="auth-stage__step-title">{title}</strong>
            <span className="auth-stage__step">{body}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

function OfferPanel({ days }: { days: number }) {
  const t = useTranslations("auth.stage.offer");
  const steps: TimelineStep[] = [
    {
      icon: Check,
      label: t("todayLabel"),
      title: t("todayTitle", { days }),
      body: t("todayBody"),
    },
    {
      icon: ArrowRight,
      label: t("endLabel", { days }),
      title: t("endTitle"),
      body: t("endBody"),
    },
    {
      icon: Lock,
      label: t("anytimeLabel"),
      title: t("anytimeTitle"),
      body: t("anytimeBody"),
    },
  ];
  return (
    <aside className="auth-stage__panel" aria-label={t("aria")}>
      <div className="auth-stage__panel-inner">
        <p className="auth-stage__headline">
          {t.rich("headline", { ...stageEmphasis, days })}
        </p>
        <p className="auth-stage__lead auth-stage__lead--phone">
          {t("leadPhone")}
        </p>
        <p className="auth-stage__lead auth-stage__lead--wide">{t("lead")}</p>
        <AuthStageTimeline steps={steps} />
        <div className="auth-stage__trust">
          <Shield className="auth-stage__trust-icon" aria-hidden="true" />
          <span>{t("trustLine")}</span>
        </div>
      </div>
    </aside>
  );
}

function AiClientPanel({ days }: { days: number }) {
  const t = useTranslations("auth.stage.aiClient");
  const tOffer = useTranslations("auth.stage.offer");
  const steps: TimelineStep[] = [
    {
      icon: Plug,
      label: t("step1Label"),
      title: t("step1Title"),
      body: t("step1Body"),
    },
    {
      icon: ArrowRight,
      label: t("step2Label"),
      title: t("step2Title", { days }),
      body: t("step2Body"),
    },
    {
      icon: Lock,
      label: t("step3Label"),
      title: t("step3Title"),
      body: t("step3Body"),
    },
  ];
  return (
    <aside className="auth-stage__panel" aria-label={t("aria")}>
      <div className="auth-stage__panel-inner">
        <p className="auth-stage__headline">
          {t.rich("headline", stageEmphasis)}
        </p>
        <p className="auth-stage__lead">{t("lead")}</p>
        <AuthStageTimeline steps={steps} />
        <div className="auth-stage__trust">
          <Shield className="auth-stage__trust-icon" aria-hidden="true" />
          <span>{tOffer("trustLine")}</span>
        </div>
      </div>
    </aside>
  );
}

function SelfHostedPanel() {
  const t = useTranslations("auth.stage.selfHosted");
  // Invite an MCP connection only where the connector is on.
  const mcpEnabled =
    useOptionalDeploymentRuntime()?.mcpConnectorEnabled === true;
  const steps: TimelineStep[] = [
    {
      icon: KeyRound,
      label: t("step1Label"),
      title: t("step1Title"),
      body: t("step1Body"),
    },
    {
      icon: Plug,
      label: t("step2Label"),
      title: t("step2Title"),
      body: mcpEnabled ? t("step2Body") : t("step2BodyMcpOff"),
    },
    {
      icon: Lock,
      label: t("step3Label"),
      title: t("step3Title"),
      body: t("step3Body"),
    },
  ];
  return (
    <aside className="auth-stage__panel" aria-label={t("aria")}>
      <div className="auth-stage__panel-inner">
        <p className="auth-stage__headline">
          {t.rich("headline", stageEmphasis)}
        </p>
        <p className="auth-stage__lead">{t("lead")}</p>
        <AuthStageTimeline steps={steps} />
      </div>
    </aside>
  );
}

function BrandPanel({
  phoneTitle,
  phoneSub,
}: {
  phoneTitle?: ReactNode;
  phoneSub?: ReactNode;
}) {
  const t = useTranslations("auth.stage.brand");
  return (
    <aside
      className="auth-stage__panel auth-stage__panel--brand"
      aria-label={t("aria")}
    >
      <div className="auth-stage__sanctuary-art" aria-hidden="true">
        <svg
          className="auth-stage__sanctuary-arcs"
          viewBox="0 0 640 640"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <path
            d="M-40 486C140 392 310 510 680 296"
            stroke="currentColor"
            strokeOpacity="0.16"
            strokeWidth="1"
          />
          <path
            d="M-40 524C160 430 330 548 680 334"
            stroke="currentColor"
            strokeOpacity="0.09"
            strokeWidth="0.9"
          />
        </svg>
        <Image
          src={SPLASH_MARK_SRC}
          alt=""
          width={360}
          height={360}
          unoptimized
          draggable={false}
          className="auth-stage__sanctuary-mark"
        />
      </div>
      {phoneTitle != null ? (
        <div className="auth-stage__phone-cap" aria-hidden="true">
          <p className="auth-stage__phone-title">{phoneTitle}</p>
          {phoneSub ? (
            <p className="auth-stage__phone-sub">{phoneSub}</p>
          ) : null}
        </div>
      ) : null}
      <div className="auth-stage__panel-inner">
        <p className="auth-stage__headline">
          {t.rich("headline", stageEmphasis)}
        </p>
        <p className="auth-stage__lead">{t("lead")}</p>
      </div>
    </aside>
  );
}

/**
 * § 312k and § 356a links stay on every account screen of the hosted app, in
 * plain sight at the foot of the page, away from the form.
 */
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
