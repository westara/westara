"use client";

import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { useOptionalFeedbackSheet } from "@/components/captain/feedback/feedback-context";
import { FeedbackProvider } from "@/components/captain/feedback/feedback-provider";
import { TimezoneSelect } from "@/components/captain/timezone-select";
import { OnboardingBriefingPreview } from "@/components/onboarding/onboarding-briefing-preview";
import { OnboardingCompleteHero } from "@/components/onboarding/onboarding-complete-hero";
import { OnboardingFlowShell } from "@/components/onboarding/onboarding-flow-shell";
import { OnboardingFocusMark } from "@/components/onboarding/onboarding-focus-mark";
import { OnboardingOptionCard } from "@/components/onboarding/onboarding-option-card";
import { OnboardingStepTransition } from "@/components/onboarding/onboarding-step-transition";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useOnboardingCopy } from "@/hooks/use-onboarding-copy";
import { useOnboardingFunnelAnalytics } from "@/hooks/use-onboarding-funnel-analytics";
import {
  captainFetchErrorFromResult,
  captainFetchResult,
} from "@/lib/api/captain-fetch-shared";
import {
  CAPTAIN_FOCUS_VALUES,
  type CaptainFocus,
  DEFAULT_CAPTAIN_FOCUS,
} from "@/lib/captain/core/captain-focus-shared";
import { earlyAccessFeedbackHref } from "@/lib/captain/core/early-access-shared";
import { resolveDefaultCaptainTimezone } from "@/lib/captain/profile/timezone-shared";
import { isCaptainLocale } from "@/lib/i18n/config";
import { resolveExploreFirstCompletion } from "@/lib/onboarding/onboarding-explore-first-shared";
import { resolveOnboardingHandoffRedirect } from "@/lib/onboarding/onboarding-handoff-shared";
import { resolveDefaultPortfolioChoice } from "@/lib/onboarding/onboarding-intent-shared";
import {
  type OnboardingPlanBadge,
  resolveOnboardingPlanBadge,
} from "@/lib/onboarding/onboarding-plan-shared";
import {
  isOnboardingCurrency,
  ONBOARDING_CURRENCIES,
  type OnboardingCurrency,
  resolveDefaultCaptainCurrency,
  shouldSkipOnboardingProfileStep,
} from "@/lib/onboarding/onboarding-profile-defaults-shared";
import type { OnboardingStep } from "@/lib/onboarding/onboarding-shared";
import { visibleOnboardingSteps } from "@/lib/onboarding/onboarding-shared";
import {
  readOnboardingWizardInitialState,
  resolveOnboardingStepWhenSkipped,
} from "@/lib/onboarding/onboarding-wizard-state-shared";
import {
  clearOnboardingWizardSnapshot,
  readOnboardingWizardSnapshotForEmail,
  writeOnboardingWizardSnapshot,
} from "@/lib/onboarding/onboarding-wizard-storage-shared";
import {
  clearSignupIntent,
  readSignupIntentForEmail,
  shouldSkipOnboardingFocusStep,
} from "@/lib/onboarding/signup-intent-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

type OnboardingWizardProps = {
  initialDisplayName?: string;
  /** Prefill from user_settings when set at register. */
  initialCaptainFocus?: CaptainFocus;
  /** Bound to signup intent so chips from another account cannot apply. */
  sessionEmail?: string;
  /** Current Tarif for the launch summary (Free / Solo / Family). */
  planId?: string | null;
};

function StepDescription({ children }: { children: string }) {
  return (
    <p className="text-[0.9375rem] leading-relaxed text-muted-foreground sm:text-sm">
      {children}
    </p>
  );
}

/** Same field surface as login / sign-up conversion inputs. */
const ONBOARDING_TEXT_INPUT_CLASS = "auth-conversion-input captain-touch";

/** Recap rows: one size for label and value (15px → 14px). */
const ONBOARDING_SUMMARY_ROW_CLASS =
  "flex items-baseline justify-between gap-4";
const ONBOARDING_SUMMARY_LABEL_CLASS = "min-w-0 text-muted-foreground";
const ONBOARDING_SUMMARY_VALUE_CLASS =
  "min-w-0 text-right font-medium text-foreground";

export function OnboardingWizard({
  initialDisplayName = "",
  initialCaptainFocus,
  sessionEmail = "",
  planId = null,
}: OnboardingWizardProps) {
  const router = useRouter();
  const copy = useOnboardingCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const localeRaw = useLocale();
  const locale = isCaptainLocale(localeRaw) ? localeRaw : null;
  const { syncContext, trackStepCompleted, getTotalDurationMs } =
    useOnboardingFunnelAnalytics();
  const serverInitial = useMemo(
    () =>
      readOnboardingWizardInitialState({
        initialDisplayName,
        locale,
        initialCaptainFocus,
      }),
    [initialCaptainFocus, initialDisplayName, locale],
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const [showPreferences, setShowPreferences] = useState(false);

  const [displayName, setDisplayName] = useState(serverInitial.displayName);
  const [baseCurrency, setBaseCurrency] = useState(serverInitial.baseCurrency);
  const [timezone, setTimezone] = useState(serverInitial.timezone);
  const [stepIndex, setStepIndex] = useState(serverInitial.stepIndex);
  /** Farthest step opened — rail allows jump back without losing forward access. */
  const [maxVisitedStepIndex, setMaxVisitedStepIndex] = useState(
    serverInitial.stepIndex,
  );
  const [captainFocus, setCaptainFocus] = useState<CaptainFocus>(
    serverInitial.captainFocus,
  );
  const [portfolioChoice, setPortfolioChoice] = useState(
    serverInitial.portfolioChoice,
  );

  /**
   * Freeze skip decisions from signup / first paint — do not recompute from live
   * displayName or the profile step vanishes while the user is typing.
   */
  const [includeProfile, setIncludeProfile] = useState(
    serverInitial.includeProfile,
  );
  const [includeFocus, setIncludeFocus] = useState(serverInitial.includeFocus);

  const [storageApplied, setStorageApplied] = useState(false);
  const [signupIntentApplied, setSignupIntentApplied] = useState(false);

  // Restore after mount only — never during SSR / hydration first paint.
  // queueMicrotask: defer setState (react-hooks/set-state-in-effect).
  useEffect(() => {
    if (storageApplied) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;

      const snapshot = readOnboardingWizardSnapshotForEmail(sessionEmail);
      if (snapshot) {
        setStorageApplied(true);
        setSignupIntentApplied(true);
        const restoredName =
          snapshot.displayName?.trim() || initialDisplayName.trim();
        const restoredIncludeProfile =
          !shouldSkipOnboardingProfileStep(restoredName);
        const signupIntent = readSignupIntentForEmail(sessionEmail);
        const restoredIncludeFocus =
          !shouldSkipOnboardingFocusStep(signupIntent);
        setIncludeProfile(restoredIncludeProfile);
        setIncludeFocus(restoredIncludeFocus);
        const focus =
          snapshot.captainFocus ??
          signupIntent?.captainFocus ??
          initialCaptainFocus ??
          DEFAULT_CAPTAIN_FOCUS;
        const restoredSteps = visibleOnboardingSteps(focus, {
          includeProfile: restoredIncludeProfile,
          includeFocus: restoredIncludeFocus,
        });
        const resolvedStep = resolveOnboardingStepWhenSkipped(
          snapshot.step,
          restoredSteps,
          restoredIncludeProfile,
          restoredIncludeFocus,
        );
        const idx = resolvedStep ? restoredSteps.indexOf(resolvedStep) : -1;
        setCaptainFocus(focus);
        setPortfolioChoice(resolveDefaultPortfolioChoice(focus));
        if (idx >= 0) {
          setStepIndex(idx);
          setMaxVisitedStepIndex((max) => Math.max(max, idx));
        }
        if (snapshot.displayName?.trim()) {
          setDisplayName(snapshot.displayName);
        }
        if (isOnboardingCurrency(snapshot.baseCurrency)) {
          setBaseCurrency(snapshot.baseCurrency);
        }
        if (snapshot.timezone) setTimezone(snapshot.timezone);
        return;
      }

      // No wizard snapshot — apply signup focus intent + browser TZ once.
      setStorageApplied(true);
      if (!signupIntentApplied) {
        setSignupIntentApplied(true);
        const intent = readSignupIntentForEmail(sessionEmail);
        if (intent?.focusChosen) {
          setIncludeFocus(false);
          setCaptainFocus(intent.captainFocus);
          setPortfolioChoice(
            resolveDefaultPortfolioChoice(intent.captainFocus),
          );
          setStepIndex(0);
        }
      }
      const browserTz = resolveDefaultCaptainTimezone();
      setTimezone(browserTz);
      setBaseCurrency(
        resolveDefaultCaptainCurrency({ locale, timezone: browserTz }),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [
    storageApplied,
    signupIntentApplied,
    initialDisplayName,
    initialCaptainFocus,
    sessionEmail,
    locale,
  ]);

  const visibleSteps = useMemo(
    () =>
      visibleOnboardingSteps(captainFocus, {
        includeProfile,
        includeFocus,
      }),
    [captainFocus, includeFocus, includeProfile],
  );
  const clampedStepIndex = Math.min(stepIndex, visibleSteps.length - 1);
  // Adjust max during render when the derived index advances (React “store
  // info from previous renders”) — Strict Mode safe; not set-state-in-effect.
  if (clampedStepIndex > maxVisitedStepIndex) {
    setMaxVisitedStepIndex(clampedStepIndex);
  }
  const step = visibleSteps[clampedStepIndex];
  const trimmedName = displayName.trim();
  const planBadge: OnboardingPlanBadge = resolveOnboardingPlanBadge(planId);
  const continueLabel = copy.nav.continueLabel(step, visibleSteps, {
    captainFocus,
  });
  const selectableStepIds = useMemo(() => {
    const maxIdx = Math.min(
      Math.max(maxVisitedStepIndex, clampedStepIndex),
      visibleSteps.length - 1,
    );
    return visibleSteps.slice(0, maxIdx + 1);
  }, [clampedStepIndex, maxVisitedStepIndex, visibleSteps]);
  const funnelContext = useMemo(
    () => ({ step, captainFocus, portfolioChoice }),
    [captainFocus, portfolioChoice, step],
  );

  useEffect(() => {
    syncContext(funnelContext);
  }, [funnelContext, syncContext]);

  // Persist after hydrate restore finished — avoid writing SSR defaults over session.
  useEffect(() => {
    if (!storageApplied) return;
    writeOnboardingWizardSnapshot({
      step,
      captainFocus,
      email: sessionEmail,
      displayName,
      baseCurrency,
      timezone,
      portfolioChoice,
    });
  }, [
    storageApplied,
    step,
    captainFocus,
    sessionEmail,
    displayName,
    baseCurrency,
    timezone,
    portfolioChoice,
  ]);

  async function finish(options?: { exploreFirst?: boolean }) {
    const exploreFirst = options?.exploreFirst ?? false;
    const exploreDefaults = exploreFirst
      ? resolveExploreFirstCompletion({
          step,
          captainFocus,
          displayName,
          defaultDisplayName: copy.defaults.displayName,
          baseCurrency,
          timezone,
        })
      : null;

    setError(null);
    await withBusy(setSubmitting, async () => {
      const effectiveFocus = exploreDefaults?.captainFocus ?? captainFocus;
      const effectivePortfolio =
        exploreDefaults?.portfolioChoice ?? portfolioChoice;
      const effectiveName = exploreDefaults?.displayName ?? trimmedName;
      const result = await captainFetchResult<{
        error?: string;
        redirectTo?: string;
      }>("/api/onboarding/complete", {
        method: "POST",
        body: JSON.stringify({
          profile: {
            displayName: effectiveName,
            baseCurrency,
            timezone,
          },
          portfolioChoice: effectivePortfolio,
          captainFocus: effectiveFocus,
          analytics: {
            totalDurationMs: getTotalDurationMs(),
            exploreFirst: exploreFirst || undefined,
            skippedAtStep: exploreFirst ? step : undefined,
          },
        }),
      });
      if (!result.ok) {
        const fetchErr = captainFetchErrorFromResult(result);
        setError(result.error || copy.errors.completeFailed);
        // Toast only for 5xx/network so the form error is not doubled for 4xx.
        if (fetchErr.status >= 500) {
          toastCaptainError(copy.errors.completeFailed, fetchErr);
        }
        return;
      }
      clearOnboardingWizardSnapshot();
      clearSignupIntent();
      const redirectTo =
        result.data.redirectTo ??
        resolveOnboardingHandoffRedirect({
          captainFocus: effectiveFocus,
          portfolioChoice: effectivePortfolio,
          exploreFirst,
        });
      router.push(redirectTo);
      router.refresh();
    });
  }

  function next() {
    if (step === "profile" && !trimmedName) {
      setError(copy.errors.nameRequired);
      document.getElementById("onb-name")?.focus();
      return;
    }
    setError(null);

    if (step === "complete") {
      void finish();
      return;
    }

    trackStepCompleted(step, funnelContext);
    setStepIndex((i) => Math.min(i + 1, visibleSteps.length - 1));
  }

  function back() {
    setError(null);
    setStepIndex((i) => Math.max(Math.min(i, visibleSteps.length - 1) - 1, 0));
  }

  function jumpToStep(target: OnboardingStep) {
    const idx = visibleSteps.indexOf(target);
    if (idx < 0) return;
    const maxIdx = Math.max(maxVisitedStepIndex, clampedStepIndex);
    if (idx > maxIdx) return;
    setError(null);
    setStepIndex(idx);
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    next();
  }

  function renderStepContent() {
    if (step === "profile") {
      return (
        <form className="space-y-7 sm:space-y-6" onSubmit={handleFormSubmit}>
          <StepDescription>{copy.profile.description}</StepDescription>
          <div className="space-y-2">
            <Label htmlFor="onb-name">{copy.profile.displayName}</Label>
            <Input
              id="onb-name"
              className={ONBOARDING_TEXT_INPUT_CLASS}
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                if (error) setError(null);
              }}
              placeholder={copy.profile.displayNamePlaceholder}
              autoComplete="name"
              autoFocus
            />
            {trimmedName ? (
              <OnboardingBriefingPreview
                message={copy.profile.briefingPreview(trimmedName)}
              />
            ) : null}
          </div>

          {/* Display currency is first-class — drives shells and money format */}
          <div className="space-y-2">
            <Label htmlFor="onb-currency">{copy.profile.baseCurrency}</Label>
            <select
              id="onb-currency"
              className="onboarding-input-lift captain-select captain-touch h-11 min-h-11 w-full rounded-md border border-input px-3 text-sm sm:h-10 sm:min-h-10"
              value={baseCurrency}
              onChange={(e) =>
                setBaseCurrency(e.target.value as OnboardingCurrency)
              }
            >
              {ONBOARDING_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <p className="captain-type-meta leading-relaxed text-muted-foreground">
              {copy.profile.currencyHint}
            </p>
          </div>

          {/* Timezone stays optional — rarely wrong after device detect */}
          <div className="rounded-xl border border-border/50 bg-muted/10">
            <button
              type="button"
              className="captain-touch flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left text-sm"
              aria-expanded={showPreferences}
              onClick={() => setShowPreferences((open) => !open)}
            >
              <span className="min-w-0">
                <span className="block font-medium text-foreground">
                  {copy.profile.preferencesToggle}
                </span>
                <span className="captain-type-meta mt-0.5 block text-muted-foreground">
                  {timezone}
                </span>
              </span>
              <span className="captain-type-meta shrink-0 font-medium text-[var(--captain-gold-dim)]">
                {showPreferences
                  ? copy.profile.preferencesHide
                  : copy.profile.preferencesShow}
              </span>
            </button>
            {showPreferences ? (
              <div className="space-y-2 border-t border-border/50 px-3.5 py-3.5">
                <Label htmlFor="onb-tz">{copy.profile.timezone}</Label>
                <TimezoneSelect
                  id="onb-tz"
                  value={timezone}
                  onChange={setTimezone}
                  selectClassName="onboarding-input-lift captain-select captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10"
                />
                <p className="captain-type-meta text-muted-foreground">
                  {copy.profile.timezoneFootnote}
                </p>
              </div>
            ) : null}
          </div>
        </form>
      );
    }

    if (step === "focus") {
      return (
        <div className="grid gap-2.5 sm:gap-3 xl:grid-cols-3">
          {CAPTAIN_FOCUS_VALUES.map((id) => {
            const option = copy.focus.options.find((opt) => opt.id === id);
            if (!option) return null;
            return (
              <OnboardingOptionCard
                key={id}
                layout="stacked"
                active={captainFocus === id}
                mark={
                  <OnboardingFocusMark id={id} active={captainFocus === id} />
                }
                title={option.title}
                description={option.description}
                onSelect={() => {
                  setCaptainFocus(id);
                  setPortfolioChoice(resolveDefaultPortfolioChoice(id));
                  const nextSteps = visibleOnboardingSteps(id, {
                    includeProfile,
                    includeFocus,
                  });
                  setStepIndex((i) => Math.min(i, nextSteps.length - 1));
                }}
              />
            );
          })}
        </div>
      );
    }

    if (step === "complete") {
      return (
        <div className="space-y-6 text-center">
          <OnboardingCompleteHero focus={captainFocus} />
          {/* One choice-aware card — no extra notes (integrations/alerts dilute the CTA) */}
          <div className="mx-auto w-full max-w-md rounded-xl border border-[var(--captain-gold)]/20 bg-[var(--captain-gold)]/5 px-4 py-4 text-left sm:px-5 sm:py-4">
            <p className="captain-type-label text-[var(--captain-gold-dim)]">
              {copy.complete.handoffEyebrow}
            </p>
            <p className="mt-2.5 text-sm font-medium leading-snug text-foreground sm:mt-3">
              {copy.complete.handoffTitle}
            </p>
            <p className="captain-type-meta mt-2 leading-relaxed text-muted-foreground">
              {copy.complete.handoffBody}
            </p>
          </div>
          <div className="flex flex-col items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              className="captain-touch captain-type-meta h-11 min-h-11 text-muted-foreground sm:h-9 sm:min-h-9"
              onClick={() => setShowSummary((open) => !open)}
            >
              {showSummary
                ? copy.complete.hideDetails
                : copy.complete.showDetails}
            </Button>
            {showSummary ? (
              <div className="w-full rounded-xl border border-border/50 bg-muted/15 p-4 text-left text-[0.9375rem] leading-relaxed text-muted-foreground sm:text-sm">
                <dl className="space-y-2.5">
                  <div className={ONBOARDING_SUMMARY_ROW_CLASS}>
                    <dt className={ONBOARDING_SUMMARY_LABEL_CLASS}>
                      {copy.complete.summary.displayName}
                    </dt>
                    <dd className={ONBOARDING_SUMMARY_VALUE_CLASS}>
                      {displayName}
                    </dd>
                  </div>
                  <div className={ONBOARDING_SUMMARY_ROW_CLASS}>
                    <dt className={ONBOARDING_SUMMARY_LABEL_CLASS}>
                      {copy.complete.summary.baseCurrency}
                    </dt>
                    <dd className={ONBOARDING_SUMMARY_VALUE_CLASS}>
                      {baseCurrency}
                    </dd>
                  </div>
                  <div className={ONBOARDING_SUMMARY_ROW_CLASS}>
                    <dt className={ONBOARDING_SUMMARY_LABEL_CLASS}>
                      {copy.complete.summary.plan}
                    </dt>
                    <dd className={ONBOARDING_SUMMARY_VALUE_CLASS}>
                      {copy.complete.planLabel(planBadge)}
                    </dd>
                  </div>
                  <div className={ONBOARDING_SUMMARY_ROW_CLASS}>
                    <dt className={ONBOARDING_SUMMARY_LABEL_CLASS}>
                      {copy.complete.summary.focus}
                    </dt>
                    <dd className={ONBOARDING_SUMMARY_VALUE_CLASS}>
                      {copy.complete.focusLabel(captainFocus)}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : null}
          </div>
        </div>
      );
    }

    return null;
  }

  return (
    <FeedbackProvider>
      <OnboardingFlowShell
        stepIndex={clampedStepIndex}
        currentStep={step}
        visibleSteps={visibleSteps}
        onStepSelect={jumpToStep}
        selectableStepIds={selectableStepIds}
      >
        <OnboardingStepTransition key={step} stepKey={step}>
          {renderStepContent()}
        </OnboardingStepTransition>

        {error ? (
          <p className="mt-4 text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        <CaptainDecisionRow className="mt-8 border-t border-border/60 pt-6">
          {clampedStepIndex > 0 ? (
            <Button
              type="button"
              variant="outline"
              className="captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10"
              disabled={submitting}
              onClick={back}
            >
              <ArrowLeft className="size-4" aria-hidden />
              {copy.nav.back}
            </Button>
          ) : null}
          <Button
            variant="gold"
            type="button"
            data-testid={
              step === "complete" ? "onboarding-finish-setup" : undefined
            }
            className="onboarding-primary-cta captain-touch captain-bg-gold captain-bg-gold-hover h-11 min-h-11 font-semibold captain-text-on-gold sm:h-10 sm:min-h-10"
            disabled={submitting}
            onClick={() => void next()}
          >
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                {copy.nav.settingUp}
              </>
            ) : (
              <>
                {continueLabel}
                {step !== "complete" ? (
                  <ArrowRight className="size-4" aria-hidden />
                ) : null}
              </>
            )}
          </Button>
        </CaptainDecisionRow>

        {/*
          Soft skip only on profile (rare when name already from signup).
          Never on Ziele — competing with “Weiter” undercuts completion;
          Abmelden in header is the real exit if they leave.
        */}
        {step === "profile" ? (
          <div className="mt-5 space-y-2 text-center">
            <Button
              type="button"
              variant="outline"
              data-testid="onboarding-explore-first"
              className="captain-touch h-11 min-h-11 w-full text-sm font-medium sm:w-auto"
              disabled={submitting}
              onClick={() => void finish({ exploreFirst: true })}
            >
              {copy.nav.exploreFirst}
            </Button>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {copy.nav.exploreFirstHint}
            </p>
          </div>
        ) : null}

        <OnboardingFeedbackFooter
          prompt={copy.nav.needHelp}
          cta={copy.nav.helpDeck}
        />
      </OnboardingFlowShell>
    </FeedbackProvider>
  );
}

/** In-app feedback — Help is gated behind completed onboarding (dead loop). */
function OnboardingFeedbackFooter({
  prompt,
  cta,
}: {
  prompt: string;
  cta: string;
}) {
  const feedback = useOptionalFeedbackSheet();
  const ctaClassName =
    "font-medium text-[var(--captain-gold)] underline-offset-4 hover:underline captain-focus-ring rounded-sm";

  return (
    <p
      className="captain-type-meta mt-6 text-center text-muted-foreground"
      data-testid="onboarding-feedback-line"
    >
      {prompt}{" "}
      {feedback ? (
        <button
          type="button"
          className={ctaClassName}
          onClick={() => feedback.openFeedback()}
        >
          {cta}
        </button>
      ) : (
        <a href={earlyAccessFeedbackHref()} className={ctaClassName}>
          {cta}
        </a>
      )}
    </p>
  );
}
