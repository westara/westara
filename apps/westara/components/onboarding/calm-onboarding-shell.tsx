"use client";

import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef } from "react";

import { LanguageToggle } from "@/components/captain/language-toggle";
import {
  CALM_FONT_CLASS,
  CalmBrandStyle,
} from "@/components/onboarding/calm-brand";
import { OnboardingShellActions } from "@/components/onboarding/onboarding-shell-actions";
import { OnboardingShellBrand } from "@/components/onboarding/onboarding-shell-brand";
import { cn } from "@/lib/utils";

import "@/components/auth/site-action.css";
import "./calm-onboarding.css";

/**
 * Full-bleed canvas for the first screens: brand and sign-out at the top, one
 * question in the middle, the language at the foot. No sidebar, no slides.
 */
export function CalmOnboardingShell({
  step,
  total,
  wide = false,
  onBack,
  children,
}: {
  /** 1-based. The bar has one segment per question this person gets. */
  step: number;
  total: number;
  /** The sample overview needs more room than a question. */
  wide?: boolean;
  onBack?: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("calmOnboarding");
  return (
    <div className={cn("calm", CALM_FONT_CLASS)} data-testid="calm-onboarding">
      <CalmBrandStyle />
      <header className="calm__bar">
        <OnboardingShellBrand />
        <OnboardingShellActions variant="signOutOnly" />
      </header>
      <main className="calm__main" data-wide={wide || undefined}>
        <div className="calm__top">
          {onBack ? (
            <button
              type="button"
              className="calm__back captain-focus-ring captain-touch"
              aria-label={t("back")}
              onClick={onBack}
            >
              <ArrowLeft className="size-4" aria-hidden />
            </button>
          ) : null}
          {total > 0 ? (
            <div
              className="calm__progress"
              role="progressbar"
              aria-label={t("progress", { current: step, total })}
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={step}
            >
              {Array.from({ length: total }, (_, index) => (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: fixed segments
                  key={index}
                  data-done={index < step || undefined}
                />
              ))}
            </div>
          ) : null}
        </div>
        {children}
      </main>
      <footer className="calm__foot">
        <LanguageToggle globe className="calm__language" />
      </footer>
    </div>
  );
}

/** Names the group of answers below the question. */
export const CALM_QUESTION_ID = "calm-question";

/** Question and one quiet line. Takes focus so each screen is announced. */
export function CalmHeading({ title, sub }: { title: ReactNode; sub: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // The name field focuses itself; do not take that away.
    if (document.activeElement?.tagName === "INPUT") return;
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="calm__heading">
      <h1 ref={ref} id={CALM_QUESTION_ID} tabIndex={-1}>
        {title}
      </h1>
      <p>{sub}</p>
    </div>
  );
}
