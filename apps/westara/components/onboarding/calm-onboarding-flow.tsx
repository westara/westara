"use client";

import {
  FileUp,
  House,
  Landmark,
  LayoutDashboard,
  Loader2,
  type LucideIcon,
  PencilLine,
  Plug,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { stageEmphasis } from "@/components/auth/auth-stage-emphasis";
import { CalmChoiceCard } from "@/components/onboarding/calm-choice-card";
import { CalmNameAvatar } from "@/components/onboarding/calm-name-avatar";
import {
  CALM_QUESTION_ID,
  CalmHeading,
  CalmOnboardingShell,
} from "@/components/onboarding/calm-onboarding-shell";
import { CalmSourcesPicture } from "@/components/onboarding/calm-sources-picture";
import { OnboardingStepTransition } from "@/components/onboarding/onboarding-step-transition";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useOnboardingFunnelAnalytics } from "@/hooks/use-onboarding-funnel-analytics";
import { DISPLAY_NAME_MAX_LENGTH } from "@/hooks/use-save-display-name";
import {
  captainFetchJson,
  captainFetchResult,
} from "@/lib/api/captain-fetch-shared";
import {
  CAPTAIN_FOCUS_VALUES,
  type CaptainFocus,
} from "@/lib/captain/core/captain-focus-shared";
import { resolveDefaultCaptainTimezone } from "@/lib/captain/profile/timezone-shared";
import { saveCalmAssistantChoice } from "@/lib/onboarding/calm-assistant-choice-client";
import {
  readCalmDraft,
  subscribeCalmDraft,
  writeCalmDraft,
} from "@/lib/onboarding/calm-onboarding-draft-client";
import {
  CALM_ASSISTANTS,
  CALM_DATA_PATHS,
  CALM_FUNNEL_STEP,
  type CalmAnswers,
  type CalmAssistant,
  type CalmDataPath,
  type CalmDraft,
  type CalmScreen,
  calmAssistantIncludes,
  isCalmAssistant,
  isCalmScreenAnswered,
  parseCalmDraft,
  resolveCalmAssistantPayload,
  resolveCalmDestination,
  serializeCalmDraft,
  toggleCalmAssistant,
} from "@/lib/onboarding/calm-onboarding-shared";
import { buildParkedPreferenceCompletion } from "@/lib/onboarding/preference-wizard-shared";
import { useOptionalDeploymentRuntime } from "@/providers/deployment-provider";

const FOCUS_ICONS: Record<CaptainFocus, LucideIcon> = {
  unified: LayoutDashboard,
  household: House,
  portfolio: TrendingUp,
};

const DATA_ICONS: Record<CalmDataPath, LucideIcon> = {
  import: FileUp,
  account: PencilLine,
};

const ASSISTANT_ICONS: Record<CalmAssistant, LucideIcon> = {
  builtin: Sparkles,
  mcp: Plug,
};

function cardIcon(Icon: LucideIcon) {
  return <Icon strokeWidth={1.5} />;
}

type CalmOnboardingFlowProps = {
  userId: string;
  sessionEmail: string;
  /** Known name, or "" when there is none yet. */
  displayName: string;
  /** App focus already stored; skipping the question keeps it. */
  storedFocus: CaptainFocus;
  screens: readonly CalmScreen[];
  /** Own-client option only while the MCP connector is on. */
  mcpEnabled: boolean;
};

/** The first screens. Every answer can be skipped, and nothing costs money. */
export function CalmOnboardingFlow({
  userId,
  sessionEmail,
  displayName,
  storedFocus,
  screens,
  mcpEnabled,
}: CalmOnboardingFlowProps) {
  const t = useTranslations("calmOnboarding");
  const tFocus = useTranslations("onboarding.focus");
  const selfHosted = useOptionalDeploymentRuntime()?.mode === "sovereign";
  const locale = useLocale();
  const router = useRouter();
  const { syncContext, trackStepCompleted, getTotalDurationMs } =
    useOnboardingFunnelAnalytics();
  const raw = useSyncExternalStore(subscribeCalmDraft, readCalmDraft, () => "");
  const draft = useMemo(
    () => parseCalmDraft(raw, sessionEmail),
    [raw, sessionEmail],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assistantTouched, setAssistantTouched] = useState(false);

  const { answers } = draft;
  const captainFocus = answers.focus ?? storedFocus;
  const index = Math.max(0, draft.screen ? screens.indexOf(draft.screen) : 0);
  const screen = screens[index] ?? null;
  const effectiveAssistant =
    answers.assistant === null && !assistantTouched
      ? "builtin"
      : answers.assistant;
  const effectiveAnswers: CalmAnswers =
    screen === "assistant"
      ? { ...answers, assistant: effectiveAssistant }
      : answers;
  const portfolioChoice = answers.data === "import" ? "import" : "fresh";

  useEffect(() => {
    syncContext({
      step: screen ? CALM_FUNNEL_STEP[screen] : "complete",
      captainFocus,
      portfolioChoice,
    });
  }, [captainFocus, portfolioChoice, screen, syncContext]);

  function write(next: Partial<Omit<CalmDraft, "email">>) {
    writeCalmDraft(
      serializeCalmDraft({ ...draft, ...next, email: sessionEmail }),
    );
  }

  function answer(patch: Partial<CalmAnswers>) {
    setError(null);
    write({ answers: { ...answers, ...patch } });
  }

  // The answers go when this page goes. Dropping them any earlier would show the
  // first question again while the dashboard loads.
  const finished = useRef(false);
  useEffect(
    () => () => {
      if (finished.current) writeCalmDraft("");
    },
    [],
  );

  /** Save first, then leave: a failed save keeps every answer on screen. */
  const finish = useCallback(
    async (given: CalmAnswers, options: { later?: boolean } = {}) => {
      setBusy(true);
      setError(null);
      const assistantAnswer = resolveCalmAssistantPayload(given.assistant);
      const assistant = isCalmAssistant(assistantAnswer)
        ? assistantAnswer
        : null;
      const focus = given.focus ?? storedFocus;
      const result = await captainFetchResult("/api/onboarding/complete", {
        method: "POST",
        body: JSON.stringify({
          ...buildParkedPreferenceCompletion({
            displayName: displayName || given.name,
            locale,
            timezone: resolveDefaultCaptainTimezone(),
            captainFocus: focus,
          }),
          portfolioChoice: given.data === "import" ? "import" : "fresh",
          ...(screens.includes("assistant") && assistantAnswer
            ? { assistant: assistantAnswer }
            : {}),
          analytics: {
            totalDurationMs: Math.min(getTotalDurationMs(), 3_600_000),
            ...(options.later
              ? { exploreFirst: true, skippedAtStep: "portfolio" }
              : {}),
          },
        }),
      });
      if (!result.ok) {
        setBusy(false);
        setError(t("failed"));
        return;
      }
      if (screens.includes("name") && !given.name.trim()) {
        // Skipped here. Stored before the dashboard loads, or it asks again.
        await captainFetchJson("/api/settings/name-prompt", {
          method: "DELETE",
        }).catch(() => undefined);
      }
      if (screens.includes("assistant")) {
        saveCalmAssistantChoice(userId, assistant);
      }
      syncContext({
        step: "complete",
        captainFocus: focus,
        portfolioChoice: "fresh",
      });
      finished.current = true;
      router.replace(resolveCalmDestination(given.data, focus));
    },
    [
      displayName,
      getTotalDurationMs,
      locale,
      router,
      screens,
      storedFocus,
      syncContext,
      t,
      userId,
    ],
  );

  // Nothing to ask (an invited partner whose name is known): straight in.
  const started = useRef(false);
  useEffect(() => {
    if (screens.length > 0 || started.current) return;
    started.current = true;
    queueMicrotask(() => void finish(parseCalmDraft("", "").answers));
  }, [finish, screens]);

  function advance(given: CalmAnswers) {
    if (!screen || busy) return;
    trackStepCompleted(CALM_FUNNEL_STEP[screen], {
      step: CALM_FUNNEL_STEP[screen],
      captainFocus: given.focus ?? storedFocus,
      portfolioChoice,
    });
    const nextScreen = screens[index + 1];
    if (nextScreen) {
      write({ answers: given, screen: nextScreen });
    } else {
      write({ answers: given });
      void finish(given);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (screen && isCalmScreenAnswered(screen, effectiveAnswers)) {
      advance(effectiveAnswers);
    }
  }

  /** Enter goes on from anywhere on the screen, not only from a field. */
  function submitOnEnter(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Enter" || event.defaultPrevented) return;
    if ((event.target as HTMLElement).tagName !== "H1") return;
    event.preventDefault();
    event.currentTarget.requestSubmit();
  }

  if (!screen) {
    return (
      <CalmOnboardingShell step={0} total={0}>
        <CalmHeading title={t("saving")} sub={t("savingSub")} />
        {error ? (
          <div className="calm__actions">
            <p role="alert" className="calm__note calm__error">
              {error}
            </p>
            <Button
              type="button"
              variant="gold"
              className="onboarding-primary-cta captain-touch h-11"
              disabled={busy}
              onClick={() => void finish(answers)}
            >
              {t("retry")}
            </Button>
          </div>
        ) : null}
      </CalmOnboardingShell>
    );
  }

  const answered = isCalmScreenAnswered(screen, effectiveAnswers);
  const back = screens[index - 1];

  return (
    <CalmOnboardingShell
      step={index + 1}
      total={screens.length}
      onBack={back && !busy ? () => write({ screen: back }) : undefined}
    >
      <OnboardingStepTransition key={screen} stepKey={screen}>
        <form
          className="calm__form"
          onSubmit={submit}
          onKeyDown={submitOnEnter}
          noValidate
        >
          {screen === "name" ? (
            <>
              <CalmHeading
                title={t.rich("name.title", stageEmphasis)}
                sub={t("name.sub")}
              />
              <div className="calm__answers">
                <div className="calm__field">
                  <CalmNameAvatar name={answers.name} />
                  {/* The question above is the label people see. */}
                  <Label htmlFor="calm-name" className="sr-only">
                    {t("name.label")}
                  </Label>
                  <Input
                    id="calm-name"
                    name="displayName"
                    className="auth-conversion-input captain-touch"
                    autoComplete="given-name"
                    autoFocus
                    maxLength={DISPLAY_NAME_MAX_LENGTH}
                    placeholder={t("name.placeholder")}
                    value={answers.name}
                    onChange={(event) => answer({ name: event.target.value })}
                  />
                </div>
              </div>
            </>
          ) : null}

          {screen === "focus" ? (
            <>
              <CalmHeading
                title={t.rich("focus.title", stageEmphasis)}
                sub={t("focus.sub")}
              />
              <fieldset
                className="calm__answers"
                aria-labelledby={CALM_QUESTION_ID}
              >
                {CAPTAIN_FOCUS_VALUES.map((choice) => (
                  <CalmChoiceCard
                    key={choice}
                    name="focus"
                    value={choice}
                    mark={cardIcon(FOCUS_ICONS[choice])}
                    title={tFocus(`options.${choice}.title`)}
                    hint={tFocus(`options.${choice}.description`)}
                    checked={answers.focus === choice}
                    onSelect={() => answer({ focus: choice })}
                  />
                ))}
              </fieldset>
            </>
          ) : null}

          {screen === "assistant" ? (
            <>
              <CalmHeading
                title={t.rich("assistant.title", stageEmphasis)}
                sub={t("assistant.sub")}
              />
              <fieldset
                className="calm__answers"
                aria-labelledby={CALM_QUESTION_ID}
              >
                {CALM_ASSISTANTS.filter(
                  (choice) => choice !== "mcp" || mcpEnabled,
                ).map((choice) => (
                  <CalmChoiceCard
                    key={choice}
                    name="assistant"
                    value={choice}
                    multiple
                    mark={cardIcon(ASSISTANT_ICONS[choice])}
                    title={t(`assistant.${choice}`)}
                    hint={t(`assistant.${choice}Hint`)}
                    badge={
                      choice === "builtin" ? tFocus("recommended") : undefined
                    }
                    checked={calmAssistantIncludes(effectiveAssistant, choice)}
                    onSelect={() => {
                      setAssistantTouched(true);
                      answer({
                        assistant: toggleCalmAssistant(
                          effectiveAssistant,
                          choice,
                        ),
                      });
                    }}
                  />
                ))}
              </fieldset>
            </>
          ) : null}

          {screen === "data" ? (
            <>
              <CalmHeading
                title={t.rich("data.title", stageEmphasis)}
                sub={t("data.sub")}
              />
              <CalmSourcesPicture />
              <fieldset
                className="calm__answers"
                aria-labelledby={CALM_QUESTION_ID}
              >
                {CALM_DATA_PATHS.map((choice) => (
                  <CalmChoiceCard
                    key={choice}
                    name="data"
                    value={choice}
                    mark={cardIcon(DATA_ICONS[choice])}
                    title={t(`data.${choice}`)}
                    hint={t(`data.${choice}Hint`)}
                    checked={answers.data === choice}
                    onSelect={() => answer({ data: choice })}
                  />
                ))}
                <CalmChoiceCard
                  name="data"
                  value="openBanking"
                  disabled
                  mark={cardIcon(Landmark)}
                  title={t("data.openBanking")}
                  hint={t(
                    selfHosted
                      ? "data.openBankingCloudHint"
                      : "data.openBankingSoonHint",
                  )}
                  badge={t(
                    selfHosted
                      ? "data.openBankingCloudBadge"
                      : "data.openBankingSoonBadge",
                  )}
                  badgeTone="muted"
                  checked={false}
                  onSelect={() => undefined}
                />
              </fieldset>
            </>
          ) : null}

          <div className="calm__actions">
            {error ? (
              <p role="alert" className="calm__note calm__error">
                {error}
              </p>
            ) : null}
            <Button
              type="submit"
              variant="gold"
              className="onboarding-primary-cta captain-touch h-11"
              disabled={busy || !answered}
              aria-busy={busy || undefined}
            >
              {busy ? (
                <Loader2
                  className="size-4 animate-spin motion-reduce:animate-none"
                  aria-hidden
                />
              ) : null}
              {t("continue")}
            </Button>
            <CalmSkip
              screen={screen}
              busy={busy}
              onSkipName={() => advance({ ...answers, name: "" })}
              onSkipFocus={() => advance({ ...answers, focus: null })}
              onNoAssistant={() => advance({ ...answers, assistant: "none" })}
              onLater={() =>
                void finish({ ...answers, data: null }, { later: true })
              }
            />
          </div>
        </form>
      </OnboardingStepTransition>
    </CalmOnboardingShell>
  );
}

const CALM_NONE_HINT_ID = "calm-none-hint";

/** The quiet way on that each screen offers beside Continue. */
function CalmSkip({
  screen,
  busy,
  onSkipName,
  onSkipFocus,
  onNoAssistant,
  onLater,
}: {
  screen: CalmScreen;
  busy: boolean;
  onSkipName: () => void;
  onSkipFocus: () => void;
  onNoAssistant: () => void;
  onLater: () => void;
}) {
  const t = useTranslations("calmOnboarding");
  const ways = {
    name: { label: t("skip"), onClick: onSkipName },
    focus: { label: t("skip"), onClick: onSkipFocus },
    assistant: { label: t("assistant.none"), onClick: onNoAssistant },
    data: { label: t("data.later"), onClick: onLater },
  } as const;
  const { label, onClick } = ways[screen];
  const hinted = screen === "assistant";
  return (
    <>
      <button
        type="button"
        className="calm__quiet captain-focus-ring"
        disabled={busy}
        onClick={onClick}
        aria-describedby={hinted ? CALM_NONE_HINT_ID : undefined}
      >
        {label}
      </button>
      {hinted ? (
        <p id={CALM_NONE_HINT_ID} className="calm__note">
          {t("assistant.noneHint")}
        </p>
      ) : null}
    </>
  );
}
