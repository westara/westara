"use client";

import { Check, ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { type Ref, useState } from "react";

import { CaptainProgress } from "@/components/captain/captain-progress";
import { IntroScene } from "@/components/captain/intro-scene/intro-scene";
import { Button } from "@/components/ui/button";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { dispatchBankAisConnect } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import {
  activationGoalLabel,
  activationStepsRemaining,
} from "@/lib/captain/bridge/bridge-activation-card-shared";
import type {
  ActivationChecklistModel,
  ActivationChecklistStep,
  ActivationStepId,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  ACTIVATION_FETCH_HAND_HREF,
  activationProgressPercent,
  activationStepOpensBankConnect,
  buildActivationUpgradeHref,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  postSetupChecklistAction,
  skipActivationStep,
  unskipActivationStep,
} from "@/lib/captain/bridge/bridge-activation-client-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";

import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { formatFamilyWealthMessage } from "@/lib/captain/core/family-wealth-copy-loader";
import type { IntroSceneId } from "@/lib/captain/intro-scene/intro-scene-shared";
import { cn } from "@/lib/utils";

const RING = 30;
const RING_STROKE = 2.25;
const RING_RADIUS = (RING - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const PICTURES: Partial<Record<ActivationStepId, IntroSceneId>> = {
  "setup-accounts": "s3",
  "fetch-activity": "s1",
  "plan-budget": "s2",
  "broker-holdings": "s4",
};

type CardMode = "live" | "finish" | "summary";

type BridgeActivationCardProps = {
  model: ActivationChecklistModel;
  focus: CaptainFocus;
  mode: CardMode;
  handoffWelcome: boolean;
  /** First Übersicht: full app is on, and App-Fokus lives in the account menu. */
  showFocusHint: boolean;
  onDismiss: () => void;
  sectionRef?: Ref<HTMLElement>;
  className?: string;
  /** Another card on the page asks first: the step's button steps back. */
  quietCta?: boolean;
};

function recordCta(stepId: ActivationStepId): void {
  postSetupChecklistAction({ action: "cta", stepId });
}

function stepTitle(
  step: ActivationChecklistStep,
  copy: FamilyWealthCopy,
  done: boolean,
): string {
  if (step.id === "setup-accounts") {
    return done
      ? copy.activationStepAccountsDoneTitle
      : copy.activationStepAccountsTitle;
  }
  if (step.id === "fetch-activity") {
    return done ? copy.activationFetchDoneTitle : copy.activationFetchTitle;
  }
  if (step.id === "plan-budget") {
    return done ? copy.activationBudgetDoneTitle : copy.activationBudgetTitle;
  }
  if (step.id === "broker-holdings") {
    return done
      ? copy.activationBrokerDoneTitle
      : copy.activationStepBrokerTitle;
  }
  if (step.id === "btc-watch") return copy.activationStepBtcTitle;
  if (step.id === "invite-family") return copy.activationStepInviteFamilyTitle;
  return step.id;
}

function stepBenefit(
  step: ActivationChecklistStep,
  copy: FamilyWealthCopy,
): string {
  switch (step.id) {
    case "setup-accounts":
      return step.status === "done"
        ? copy.activationStepAccountsDoneDesc
        : copy.activationStepAccountsDesc;
    case "fetch-activity":
      return copy.activationFetchDesc;
    case "plan-budget":
      return copy.activationBudgetDesc;
    case "broker-holdings":
      return copy.activationStepBrokerDesc;
    case "btc-watch":
      return copy.activationStepBtcDesc;
    case "invite-family":
      return step.status === "plan_locked"
        ? copy.activationStepInviteFamilyPlanDesc
        : copy.activationStepInviteFamilyDesc;
    default:
      return "";
  }
}

function completeFact(
  focus: CaptainFocus,
  copy: FamilyWealthCopy,
  partial: boolean,
): string {
  if (partial) return copy.activationCompleteFactPartial;
  if (focus === "household") return copy.activationCompleteFactHousehold;
  if (focus === "portfolio") return copy.activationCompleteFactPortfolio;
  return copy.activationCompleteFactUnified;
}

export function BridgeActivationCard({
  model,
  focus,
  mode,
  handoffWelcome,
  showFocusHint,
  onDismiss,
  sectionRef,
  className,
  quietCta = false,
}: BridgeActivationCardProps) {
  const copy = useFamilyWealthCopy();
  const listedRequired = (model.listedSteps ?? model.steps).filter(
    (step) => step.tier === "required",
  );
  const openListed = listedRequired.filter((step) => step.status === "todo");
  const expandedId = openListed[0]?.id ?? null;
  const [optionalOpen, setOptionalOpen] = useState(mode !== "live");
  const [optionalExpanded, setOptionalExpanded] =
    useState<ActivationStepId | null>(null);
  const skippedCore = listedRequired.some((step) => step.status === "skipped");
  const remaining =
    model.goalRemaining ?? activationStepsRemaining(model.steps);
  const goal = activationGoalLabel(
    remaining,
    model.goalPromisesNumber ?? true,
    {
      promise: copy.activationGoal,
      promiseOne: copy.activationGoalOne,
      later: copy.activationGoalLater,
      laterOne: copy.activationGoalLaterOne,
      done: copy.activationCompleteTitle,
    },
    (template, count) => formatFamilyWealthMessage(template, { k: count }),
  );
  const subline =
    mode === "live" ? goal : completeFact(focus, copy, skippedCore);
  const goalTotal = model.goalTotal ?? model.total;
  const goalCompleted = model.goalCompleted ?? model.completed;
  const ratio = goalTotal > 0 ? goalCompleted / goalTotal : 0;
  const pictureId = mode === "live" ? expandedId : optionalExpanded;
  const quietOptionalId = resolveQuietOptionalId(
    model.optionalSteps,
    optionalExpanded,
  );

  return (
    <section
      id="bridge-getting-started"
      ref={sectionRef}
      className={cn(
        "bridge-getting-started-anchor bridge-activation-panel",
        mode === "finish" && "bridge-activation-check-enter",
        className,
      )}
      aria-labelledby="bridge-activation-heading"
      data-testid="bridge-activation-checklist"
      data-from-onboarding={handoffWelcome ? "true" : undefined}
      data-setup-complete={mode === "finish" ? "true" : undefined}
    >
      <header className="flex items-start gap-3">
        <SetupRing
          ratio={mode === "live" ? ratio : 1}
          label={mode === "live" ? goal : copy.activationCompleteTitle}
          done={mode !== "live"}
        />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <h2
              id="bridge-activation-heading"
              className="font-[family-name:var(--font-captain-display)] text-base font-semibold leading-snug tracking-tight text-foreground sm:text-lg"
            >
              {mode === "live"
                ? copy.activationTitle
                : copy.activationCompleteTitle}
            </h2>
          </div>
          {subline ? (
            <p className="captain-type-meta text-pretty text-muted-foreground">
              {subline}
            </p>
          ) : null}
          {showFocusHint ? (
            <p
              className="captain-type-meta text-pretty text-muted-foreground"
              data-testid="bridge-activation-focus-hint"
            >
              {copy.activationFocusHint}
            </p>
          ) : null}
        </div>
        {model.goalPromisesNumber || model.holdsPage ? null : (
          <button
            type="button"
            onClick={onDismiss}
            className="captain-focus-ring captain-touch -mr-1 -mt-1 flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/40 hover:text-foreground"
            aria-label={copy.activationDismissAria}
            data-testid="bridge-activation-dismiss"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </header>

      {mode === "live" ? (
        <CaptainProgress
          className="mt-3"
          variant="hairline"
          goalGradient
          value={activationProgressPercent(goalCompleted, goalTotal)}
          aria-label={goal}
        />
      ) : null}

      {mode === "live" ? (
        <ol className="captain-setup-rail">
          {listedRequired.map((step) => {
            if (step.status === "done" || step.status === "skipped")
              return null;
            if (step.id === expandedId) {
              return (
                <ExpandedStep
                  key={step.id}
                  step={step}
                  copy={copy}
                  showPicture={pictureId === step.id}
                  onLater={() => skipActivationStep(step.id)}
                  quietCta={quietCta}
                />
              );
            }
            return (
              <CompactStep
                key={step.id}
                title={stepTitle(step, copy, false)}
                quiet
              />
            );
          })}
          {listedRequired.map((step) =>
            step.status === "skipped" ? (
              <CompactStep
                key={step.id}
                title={stepTitle(step, copy, false)}
                skipped
                action={copy.activationUnskip}
                onOpen={() => unskipActivationStep(step.id)}
              />
            ) : null,
          )}
          {listedRequired.map((step) =>
            step.status === "done" ? (
              <CompactStep
                key={step.id}
                title={stepTitle(step, copy, true)}
                done
                quiet
                action={copy.activationDone}
              />
            ) : null,
          )}
        </ol>
      ) : null}

      {mode === "live" && model.bankHint ? (
        <BankHint hint={model.bankHint} copy={copy} />
      ) : null}

      {model.optionalSteps.length > 0 ? (
        <OptionalGroup
          steps={model.optionalSteps}
          copy={copy}
          quiet={mode !== "live"}
          open={optionalOpen}
          expandedId={mode !== "live" ? quietOptionalId : optionalExpanded}
          showPictureFor={pictureId}
          onToggle={() => setOptionalOpen((open) => !open)}
          onExpand={setOptionalExpanded}
        />
      ) : null}
    </section>
  );
}

function BankHint({
  hint,
  copy,
}: {
  hint: "upgrade" | "connect";
  copy: FamilyWealthCopy;
}) {
  if (hint === "upgrade") {
    return (
      <p className="captain-setup-card-indent mt-3 captain-type-meta text-muted-foreground">
        <Link
          href={buildActivationUpgradeHref({
            feature: "bank_open_banking",
            highlightPlan: "saas_pro",
            checkoutSource: "setup_open_banking",
          })}
          className="captain-focus-ring underline-offset-4 hover:text-foreground hover:underline"
        >
          {copy.activationBankHintUpgrade}
        </Link>
      </p>
    );
  }
  return (
    <p className="captain-setup-card-indent mt-3">
      <button
        type="button"
        className="captain-focus-ring captain-touch inline-flex min-h-11 items-center captain-type-meta text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        onClick={() => dispatchBankAisConnect({ returnTo: "setup" })}
      >
        {copy.activationStepOpenBankingCta}
      </button>
    </p>
  );
}

function SetupRing({
  ratio,
  label,
  done,
}: {
  ratio: number;
  label: string;
  done: boolean;
}) {
  const offset = RING_CIRCUMFERENCE * (1 - Math.min(1, Math.max(0, ratio)));
  return (
    <span
      className="relative mt-0.5 inline-flex size-[30px] shrink-0 items-center justify-center"
      aria-hidden
    >
      <svg
        width={RING}
        height={RING}
        viewBox={`0 0 ${RING} ${RING}`}
        className="absolute inset-0 -rotate-90"
        role="presentation"
        focusable="false"
      >
        <title>{label}</title>
        <circle
          cx={RING / 2}
          cy={RING / 2}
          r={RING_RADIUS}
          fill="none"
          stroke="currentColor"
          strokeWidth={RING_STROKE}
          className="text-muted-foreground/25"
        />
        <circle
          cx={RING / 2}
          cy={RING / 2}
          r={RING_RADIUS}
          fill="none"
          stroke="var(--captain-gold-cta)"
          strokeWidth={RING_STROKE}
          strokeLinecap="round"
          strokeDasharray={RING_CIRCUMFERENCE}
          strokeDashoffset={done ? 0 : offset}
        />
      </svg>
      {done ? (
        <Check className="size-3.5 text-[var(--captain-gold-dim)]" />
      ) : null}
    </span>
  );
}

function CompactStep({
  title,
  onOpen,
  done = false,
  skipped = false,
  quiet = false,
  action,
}: {
  title: string;
  onOpen?: () => void;
  done?: boolean;
  skipped?: boolean;
  /** Later required step. Visible, not a second choice. */
  quiet?: boolean;
  /** Visible side action. Skipped rows restore instead of opening. */
  action?: string;
}) {
  const mark = done ? (
    <span className="captain-setup-mark captain-setup-mark--done" aria-hidden>
      <Check strokeWidth={2.75} />
    </span>
  ) : skipped ? (
    <span
      className="captain-setup-mark captain-setup-mark--aside"
      aria-hidden
    />
  ) : (
    <span className="captain-setup-mark" aria-hidden />
  );
  const label = (
    <span
      className={
        skipped || quiet
          ? "captain-setup-rail__label captain-setup-rail__label--settled"
          : "captain-setup-rail__label"
      }
    >
      {title}
    </span>
  );
  const side =
    action && (skipped || done) ? (
      <span className="captain-setup-menu__meta">{action}</span>
    ) : quiet ? null : (
      <ChevronRight
        className="captain-setup-rail__chevron size-4"
        aria-hidden
      />
    );
  if (quiet || !onOpen) {
    return (
      <li
        className={cn(
          "captain-setup-rail__item",
          done && "captain-setup-rail__item--done",
        )}
      >
        <div className="captain-setup-rail__row captain-setup-rail__row--line captain-setup-rail__row--quiet">
          {mark}
          {label}
          {side}
        </div>
      </li>
    );
  }
  return (
    <li className="captain-setup-rail__item">
      <button
        type="button"
        className="captain-setup-rail__row captain-setup-rail__row--line captain-focus-ring captain-touch"
        aria-label={skipped && action ? `${title}. ${action}` : undefined}
        onClick={onOpen}
      >
        {mark}
        {label}
        {side}
      </button>
    </li>
  );
}

function ExpandedStep({
  step,
  copy,
  showPicture,
  onLater,
  quietCta = false,
}: {
  step: ActivationChecklistStep;
  copy: FamilyWealthCopy;
  showPicture: boolean;
  onLater: () => void;
  quietCta?: boolean;
}) {
  const scene = PICTURES[step.id];
  return (
    <li className="captain-setup-rail__item">
      <div className="captain-setup-rail__row">
        <span
          className="captain-setup-mark captain-setup-mark--next"
          aria-hidden
        />
        <div className="captain-setup-rail__body">
          <p className="captain-setup-rail__label">
            {stepTitle(step, copy, false)}
          </p>
          <p className="captain-setup-rail__benefit captain-type-meta">
            {stepBenefit(step, copy)}
          </p>
          {showPicture && scene ? (
            <div className="captain-setup-rail__picture">
              <IntroScene
                id={scene}
                caption="none"
                plain
                slideLimit={scene === "s2" ? 2 : undefined}
              />
            </div>
          ) : null}
          <div className="captain-setup-rail__actions">
            <StepActions
              step={step}
              copy={copy}
              onLater={onLater}
              quietCta={quietCta}
            />
          </div>
        </div>
      </div>
    </li>
  );
}

function StepActions({
  step,
  copy,
  onLater,
  quietCta = false,
}: {
  step: ActivationChecklistStep;
  copy: FamilyWealthCopy;
  onLater?: () => void;
  quietCta?: boolean;
}) {
  if (step.id === "fetch-activity") {
    return (
      <FetchActions
        step={step}
        copy={copy}
        onLater={onLater}
        quietCta={quietCta}
      />
    );
  }
  const label =
    step.id === "plan-budget"
      ? copy.activationBudgetCta
      : step.id === "broker-holdings"
        ? copy.activationStepBrokerCta
        : step.id === "btc-watch"
          ? copy.activationStepBtcCta
          : step.id === "setup-accounts"
            ? copy.activationStepAccountsCta
            : copy.activationStepInviteFamilyCta;
  const opensBank = activationStepOpensBankConnect(step);
  const primary =
    step.status === "plan_locked" ? (
      <Button
        variant="outline"
        className="captain-touch h-11"
        render={<Link href={step.href} onClick={() => recordCta(step.id)} />}
      >
        {copy.activationUpgradeCta}
      </Button>
    ) : opensBank ? (
      <Button
        variant={quietCta ? "outline" : "gold"}
        type="button"
        className="captain-touch h-11"
        onClick={() => {
          recordCta(step.id);
          dispatchBankAisConnect({ returnTo: "setup" });
        }}
      >
        {label}
      </Button>
    ) : (
      <Button
        variant={quietCta ? "outline" : "gold"}
        className="captain-touch h-11"
        render={<Link href={step.href} onClick={() => recordCta(step.id)} />}
      >
        {label}
      </Button>
    );
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="captain-setup-rail__cta-row">
        {primary}
        {onLater ? (
          <LaterLink label={copy.activationLater} onLater={onLater} />
        ) : null}
      </div>
      {step.id === "broker-holdings" && step.secondaryHref ? (
        <Link
          href={step.secondaryHref}
          className="captain-focus-ring captain-touch inline-flex min-h-11 items-center captain-type-meta text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          onClick={() => recordCta(step.id)}
        >
          {copy.activationStepBrokerSecondaryCta}
        </Link>
      ) : null}
      {step.status === "plan_locked" && step.planLock ? (
        <span className="captain-type-meta rounded-full border border-border/60 px-2 py-0.5 text-muted-foreground">
          {step.planLock.highlightPlan === "saas_family"
            ? copy.activationPlanBadgeFamily
            : copy.activationPlanBadgeSolo}
        </span>
      ) : null}
    </div>
  );
}

function LaterLink({ label, onLater }: { label: string; onLater: () => void }) {
  return (
    <button
      type="button"
      className="captain-focus-ring captain-touch inline-flex min-h-11 items-center captain-type-meta text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      onClick={onLater}
    >
      {label}
    </button>
  );
}

function FetchActions({
  step,
  copy,
  onLater,
  quietCta = false,
}: {
  step: ActivationChecklistStep;
  copy: FamilyWealthCopy;
  onLater?: () => void;
  quietCta?: boolean;
}) {
  return (
    <div className="captain-setup-rail__cta-row">
      <Button
        variant={quietCta ? "outline" : "gold"}
        className="captain-touch h-11"
        render={<Link href={step.href} onClick={() => recordCta(step.id)} />}
      >
        {copy.activationFetchImportCta}
      </Button>
      <Link
        href={ACTIVATION_FETCH_HAND_HREF}
        className="captain-focus-ring captain-touch inline-flex min-h-11 items-center captain-type-meta text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        onClick={() => recordCta(step.id)}
      >
        {copy.activationFetchHandCta}
      </Link>
      {onLater ? (
        <LaterLink label={copy.activationLater} onLater={onLater} />
      ) : null}
    </div>
  );
}

/** First real leftover, or the row the captain opened. Done rows stay off this card. */
function resolveQuietOptionalId(
  steps: ActivationChecklistStep[],
  opened: ActivationStepId | null,
): ActivationStepId | null {
  const left = steps.filter((step) => step.status !== "done");
  if (
    opened &&
    left.some((step) => step.id === opened && step.status !== "skipped")
  ) {
    return opened;
  }
  return (
    left.find((step) => step.status === "todo" || step.status === "plan_locked")
      ?.id ?? null
  );
}

function QuietStepAction({
  step,
  copy,
}: {
  step: ActivationChecklistStep;
  copy: FamilyWealthCopy;
}) {
  const label =
    step.status === "plan_locked"
      ? copy.activationUpgradeCta
      : step.id === "btc-watch"
        ? copy.activationStepBtcCta
        : step.id === "plan-budget"
          ? copy.activationBudgetCta
          : step.id === "broker-holdings"
            ? copy.activationStepBrokerCta
            : step.id === "setup-accounts"
              ? copy.activationStepAccountsCta
              : copy.activationStepInviteFamilyCta;
  return (
    <Link
      href={step.href}
      className="captain-focus-ring captain-touch inline-flex min-h-11 items-center captain-type-meta font-medium text-foreground underline-offset-4 hover:underline"
      onClick={() => recordCta(step.id)}
    >
      {label}
    </Link>
  );
}

function QuietExpandedStep({
  step,
  copy,
}: {
  step: ActivationChecklistStep;
  copy: FamilyWealthCopy;
}) {
  return (
    <li className="captain-setup-rail__item">
      <div className="captain-setup-rail__row">
        <span className="captain-setup-mark" aria-hidden />
        <div className="captain-setup-rail__body">
          <p className="captain-setup-rail__label">
            {stepTitle(step, copy, false)}
          </p>
          <p className="captain-setup-rail__benefit captain-type-meta">
            {stepBenefit(step, copy)}
          </p>
          {step.status === "coming_soon" ? null : (
            <div className="captain-setup-rail__actions">
              <QuietStepAction step={step} copy={copy} />
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

function OptionalGroup({
  steps,
  copy,
  quiet,
  open,
  expandedId,
  showPictureFor,
  onToggle,
  onExpand,
}: {
  steps: ActivationChecklistStep[];
  copy: FamilyWealthCopy;
  /** Complete card: no count, no done rows, no sequence rail. */
  quiet: boolean;
  open: boolean;
  expandedId: ActivationStepId | null;
  showPictureFor: ActivationStepId | null;
  onToggle: () => void;
  onExpand: (id: ActivationStepId | null) => void;
}) {
  const shown = quiet ? steps.filter((step) => step.status !== "done") : steps;
  if (shown.length === 0) return null;
  const label = quiet
    ? copy.activationOptionalQuiet
    : formatFamilyWealthMessage(copy.activationOptionalCount, {
        count: steps.length,
      });
  const list = (
    <ol
      className={cn("captain-setup-rail", quiet && "captain-setup-rail--quiet")}
    >
      {shown.map((step) => {
        if (step.status === "skipped") {
          return (
            <CompactStep
              key={step.id}
              title={stepTitle(step, copy, false)}
              skipped
              action={copy.activationUnskip}
              onOpen={() => unskipActivationStep(step.id)}
            />
          );
        }
        if (quiet && step.id === expandedId) {
          return <QuietExpandedStep key={step.id} step={step} copy={copy} />;
        }
        if (!quiet && step.id === expandedId && step.status !== "done") {
          return (
            <ExpandedStep
              key={step.id}
              step={step}
              copy={copy}
              showPicture={
                showPictureFor === step.id && step.id !== "invite-family"
              }
              onLater={() => skipActivationStep(step.id)}
            />
          );
        }
        return (
          <CompactStep
            key={step.id}
            title={stepTitle(step, copy, step.status === "done")}
            done={step.status === "done"}
            onOpen={() => onExpand(step.id)}
          />
        );
      })}
    </ol>
  );
  if (quiet) {
    return (
      <div className="mt-4 border-t border-border/40 pt-3">
        <p className="captain-setup-card-indent captain-type-meta text-muted-foreground">
          {label}
        </p>
        {list}
      </div>
    );
  }
  return (
    <div className="mt-3 border-t border-border/40 pt-1">
      <button
        type="button"
        className="captain-setup-rail-group__toggle captain-focus-ring captain-touch flex min-h-11 w-full items-center text-left captain-type-meta text-muted-foreground"
        aria-expanded={open}
        onClick={onToggle}
      >
        {label}
      </button>
      {open ? list : null}
    </div>
  );
}
