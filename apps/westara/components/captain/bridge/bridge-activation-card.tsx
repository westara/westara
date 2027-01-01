"use client";

import { Check, ChevronDown, ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { type Ref, useId, useState } from "react";

import {
  useBridgeAddAccount,
  useBridgeAsksFirstBalance,
  useBridgeBaseCurrency,
  useBridgeBaseCurrencySettled,
} from "@/components/captain/bridge/bridge-add-account";
import { BridgeFirstBalance } from "@/components/captain/bridge/bridge-first-balance";
import { CaptainProgress } from "@/components/captain/captain-progress";
import { IntroScene } from "@/components/captain/intro-scene/intro-scene";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { dispatchBankAisConnect } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { activationGoalLabel } from "@/lib/captain/bridge/bridge-activation-card-shared";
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
import { CAPTAIN_QUIET_LINK } from "@/lib/captain/core/ui-classes-shared";
import type { IntroSceneId } from "@/lib/captain/intro-scene/intro-scene-shared";
import { cn } from "@/lib/utils";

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
  /** @deprecated Focus hint removed from Day-0 setup card. */
  showFocusHint?: boolean;
  onDismiss: () => void;
  sectionRef?: Ref<HTMLElement>;
  className?: string;
  /** Another card on the page asks first: the step's button steps back. */
  quietCta?: boolean;
  /** The step that fills this dashboard; listed and opened first. */
  leadStep?: ActivationStepId;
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
  onDismiss,
  sectionRef,
  className,
  quietCta = false,
  leadStep,
}: BridgeActivationCardProps) {
  const copy = useFamilyWealthCopy();
  const core = model.steps
    .filter((step) => step.tier === "required")
    .sort((a, b) => Number(b.id === leadStep) - Number(a.id === leadStep));
  const [nextStep, ...laterSteps] = core.filter(
    (step) => step.status === "todo",
  );
  const skippedCore = core.filter((step) => step.status === "skipped");
  const live = mode === "live";
  // Vermögen asks for the first number right here, instead of a form.
  const addAccount = useBridgeAddAccount();
  const baseCurrencySettled = useBridgeBaseCurrencySettled();
  const baseCurrency = useBridgeBaseCurrency();
  const asksBalance =
    useBridgeAsksFirstBalance() && leadStep === "setup-accounts";
  const [openedLater, setOpenedLater] = useState<ActivationStepId | null>(null);
  const [optionalOpen, setOptionalOpen] = useState(false);
  const [optionalExpanded, setOptionalExpanded] =
    useState<ActivationStepId | null>(null);
  const goal = activationGoalLabel(
    model,
    copy,
    formatFamilyWealthMessage,
    nextStep?.id,
  );
  // Reopened with core steps put off: that is not „Fertig eingerichtet“.
  const setAside = mode === "summary" && skippedCore.length > 0;
  const subline = live
    ? goal
    : setAside
      ? formatFamilyWealthMessage(copy.activationGoalCount, {
          done: model.goalCompleted,
          total: model.goalTotal,
        })
      : completeFact(focus, copy, skippedCore.length > 0);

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
        {live || setAside ? null : (
          <span className="captain-setup-finish-mark" aria-hidden>
            <Check className="size-3.5" />
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <h2
              id="bridge-activation-heading"
              className="font-[family-name:var(--font-captain-display)] text-base font-semibold leading-snug tracking-tight text-foreground sm:text-lg"
            >
              {live || setAside
                ? copy.activationTitle
                : copy.activationCompleteTitle}
            </h2>
          </div>
          {subline ? (
            <p className="captain-type-meta text-pretty text-muted-foreground">
              {subline}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="captain-focus-ring captain-touch -mr-1 -mt-1 flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/40 hover:text-foreground"
          aria-label={copy.activationDismissAria}
          data-testid="bridge-activation-dismiss"
        >
          <X className="size-4" aria-hidden />
        </button>
      </header>

      {live ? (
        <>
          <CaptainProgress
            className="mt-3"
            variant="hairline"
            value={activationProgressPercent(
              model.goalCompleted,
              model.goalTotal,
            )}
            aria-label={goal}
          />
          {nextStep ? (
            <div className="captain-setup-now">
              {!baseCurrencySettled &&
              leadStep === "setup-accounts" &&
              nextStep.id === "setup-accounts" ? (
                <div
                  className="captain-first-balance min-h-[9.25rem] space-y-3"
                  aria-busy="true"
                  data-testid="bridge-setup-currency-settling"
                >
                  <Skeleton className="h-5 w-52 max-w-full rounded-md" />
                  <div className="flex flex-wrap gap-2">
                    <Skeleton className="h-11 flex-1 min-w-[10rem] rounded-xl" />
                    <Skeleton className="h-11 w-32 rounded-xl" />
                  </div>
                  <Skeleton className="h-4 w-72 max-w-full rounded-md" />
                </div>
              ) : asksBalance &&
                addAccount &&
                nextStep.id === "setup-accounts" ? (
                <BridgeFirstBalance
                  copy={copy}
                  onOtherAccount={() => {
                    recordCta(nextStep.id);
                    addAccount();
                  }}
                  onLater={() => skipActivationStep(nextStep.id)}
                  quietCta={quietCta}
                />
              ) : (
                <OpenStep
                  step={nextStep}
                  copy={copy}
                  scene={PICTURES[nextStep.id]}
                  currency={baseCurrency}
                  onLater={() => skipActivationStep(nextStep.id)}
                  quietCta={quietCta}
                  hideBenefit={model.goalCompleted === 0}
                />
              )}
            </div>
          ) : null}
          {laterSteps.length > 0 ? (
            <div className="captain-setup-then">
              <p className="captain-type-meta">{copy.activationThen}</p>
              <ul className="captain-setup-rows">
                {laterSteps.map((step) => (
                  <LaterRow
                    key={step.id}
                    step={step}
                    copy={copy}
                    open={step.id === openedLater}
                    onToggle={(open) => setOpenedLater(open ? step.id : null)}
                  />
                ))}
              </ul>
            </div>
          ) : null}
          {skippedCore.length > 0 ? (
            <ul className="captain-setup-rows">
              {skippedCore.map((step) => (
                <SkippedRow key={step.id} step={step} copy={copy} />
              ))}
            </ul>
          ) : null}
          <SetupFoot
            hint={model.bankHint}
            steps={model.goalCompleted > 0 ? model.optionalSteps : []}
            copy={copy}
            open={optionalOpen}
            expandedId={optionalExpanded}
            onToggle={() => setOptionalOpen((open) => !open)}
            onExpand={setOptionalExpanded}
          />
        </>
      ) : (
        <FinishLeftovers
          steps={[...skippedCore, ...model.optionalSteps]}
          flush={setAside}
          copy={copy}
          opened={optionalExpanded}
          onExpand={setOptionalExpanded}
        />
      )}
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
      <Link
        href={buildActivationUpgradeHref({
          feature: "bank_open_banking",
          highlightPlan: "saas_pro",
          checkoutSource: "setup_open_banking",
        })}
        className={CAPTAIN_QUIET_LINK}
      >
        {copy.activationBankHintUpgrade}
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={CAPTAIN_QUIET_LINK}
      onClick={() => dispatchBankAisConnect({ returnTo: "setup" })}
    >
      {copy.activationStepOpenBankingCta}
    </button>
  );
}

/** A step that comes later: its name, and what it offers once pressed. */
function LaterRow({
  step,
  copy,
  open,
  onToggle,
}: {
  step: ActivationChecklistStep;
  copy: FamilyWealthCopy;
  open: boolean;
  onToggle: (open: boolean) => void;
}) {
  const bodyId = useId();
  return (
    <li>
      <button
        type="button"
        className="captain-setup-rows__row captain-focus-ring captain-touch"
        aria-expanded={open}
        aria-controls={bodyId}
        data-testid={`bridge-activation-later-${step.id}`}
        onClick={() => onToggle(!open)}
      >
        <span>{stepTitle(step, copy, false)}</span>
        <ChevronRight
          className={cn(
            "size-4 shrink-0 text-muted-foreground",
            open && "rotate-90",
          )}
          aria-hidden
        />
      </button>
      <div id={bodyId} className="captain-setup-rows__body" hidden={!open}>
        <p className="captain-type-meta text-pretty text-muted-foreground">
          {stepBenefit(step, copy)}
        </p>
        <StepActions
          step={step}
          copy={copy}
          onLater={() => skipActivationStep(step.id)}
          quietCta
        />
      </div>
    </li>
  );
}

/** Put off, not gone: one press brings the step back. */
function SkippedRow({
  step,
  copy,
}: {
  step: ActivationChecklistStep;
  copy: FamilyWealthCopy;
}) {
  const title = stepTitle(step, copy, false);
  return (
    <li>
      <button
        type="button"
        className="captain-setup-rows__row captain-focus-ring captain-touch"
        aria-label={`${title}. ${copy.activationUnskip}`}
        onClick={() => unskipActivationStep(step.id)}
      >
        <span className="text-muted-foreground">{title}</span>
        <span className="captain-setup-menu__meta">
          {copy.activationUnskip}
        </span>
      </button>
    </li>
  );
}

/**
 * The one open step: words and buttons, with its picture beside them where
 * the card is wide and below them where it is not, so the button stays high.
 */
function OpenStep({
  step,
  copy,
  scene,
  currency,
  onLater,
  quietCta = false,
  hideBenefit = false,
}: {
  step: ActivationChecklistStep;
  copy: FamilyWealthCopy;
  scene?: IntroSceneId;
  currency?: string;
  onLater: () => void;
  quietCta?: boolean;
  hideBenefit?: boolean;
}) {
  return (
    <div className="captain-setup-step">
      <div className="min-w-0">
        <h3 className="captain-setup-step__title">
          {stepTitle(step, copy, false)}
        </h3>
        {hideBenefit ? null : (
          <p className="captain-setup-rail__benefit captain-type-meta">
            {stepBenefit(step, copy)}
          </p>
        )}
        <div className="mt-4">
          <StepActions
            step={step}
            copy={copy}
            onLater={onLater}
            quietCta={quietCta}
          />
        </div>
      </div>
      {scene ? (
        <div className="captain-setup-step__picture">
          <IntroScene
            id={scene}
            caption="none"
            plain
            slideLimit={scene === "s2" || scene === "s4" ? 1 : undefined}
            currency={currency}
            example
          />
        </div>
      ) : null}
    </div>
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
  onLater: () => void;
  quietCta?: boolean;
}) {
  const addAccount = useBridgeAddAccount();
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
  const openHere = opensBank
    ? () => dispatchBankAisConnect({ returnTo: "setup" })
    : step.id === "setup-accounts"
      ? addAccount
      : null;
  const primary =
    step.status === "plan_locked" ? (
      <Button
        variant="outline"
        className="captain-touch h-11 px-5"
        render={<Link href={step.href} onClick={() => recordCta(step.id)} />}
      >
        {copy.activationUpgradeCta}
      </Button>
    ) : openHere ? (
      <Button
        variant={quietCta ? "outline" : "gold"}
        type="button"
        className="captain-touch h-11 px-5"
        onClick={() => {
          recordCta(step.id);
          openHere();
        }}
      >
        {label}
      </Button>
    ) : (
      <Button
        variant={quietCta ? "outline" : "gold"}
        className="captain-touch h-11 px-5"
        render={<Link href={step.href} onClick={() => recordCta(step.id)} />}
      >
        {label}
      </Button>
    );
  const hasSecondaryLink =
    step.id === "broker-holdings" && Boolean(step.secondaryHref);

  return (
    <div className="captain-setup-actions">
      {hasSecondaryLink && step.secondaryHref ? (
        <>
          {primary}
          <div className="captain-first-balance__links">
            <Link
              href={step.secondaryHref}
              className={CAPTAIN_QUIET_LINK}
              onClick={() => recordCta(step.id)}
            >
              {copy.activationStepBrokerSecondaryCta}
            </Link>
            <LaterLink label={copy.activationLater} onLater={onLater} />
          </div>
        </>
      ) : (
        <div className="captain-setup-rail__cta-row">
          {primary}
          <LaterLink label={copy.activationLater} onLater={onLater} />
        </div>
      )}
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
    <button type="button" className={CAPTAIN_QUIET_LINK} onClick={onLater}>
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
  onLater: () => void;
  quietCta?: boolean;
}) {
  return (
    <div className="captain-setup-actions">
      <Button
        variant={quietCta ? "outline" : "gold"}
        className="captain-touch h-11 px-5"
        render={<Link href={step.href} onClick={() => recordCta(step.id)} />}
      >
        {copy.activationFetchImportCta}
      </Button>
      <div className="captain-first-balance__links">
        <Link
          href={ACTIVATION_FETCH_HAND_HREF}
          className={CAPTAIN_QUIET_LINK}
          onClick={() => recordCta(step.id)}
        >
          {copy.activationFetchHandCta}
        </Link>
        <LaterLink label={copy.activationLater} onLater={onLater} />
      </div>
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

/** Everything that can wait, on one quiet line under the step. */
function SetupFoot({
  hint,
  steps,
  copy,
  open,
  expandedId,
  onToggle,
  onExpand,
}: {
  hint: ActivationChecklistModel["bankHint"];
  steps: ActivationChecklistStep[];
  copy: FamilyWealthCopy;
  open: boolean;
  expandedId: ActivationStepId | null;
  onToggle: () => void;
  onExpand: (id: ActivationStepId | null) => void;
}) {
  const listId = useId();
  if (!hint && steps.length === 0) return null;
  return (
    <div className="captain-setup-foot">
      <div className="captain-setup-foot__line">
        {hint ? <BankHint hint={hint} copy={copy} /> : null}
        {steps.length > 0 ? (
          <button
            type="button"
            className="captain-focus-ring captain-touch inline-flex min-h-11 items-center gap-1 captain-type-meta text-muted-foreground hover:text-foreground"
            aria-expanded={open}
            aria-controls={listId}
            onClick={onToggle}
          >
            {formatFamilyWealthMessage(copy.activationOptionalCount, {
              count: steps.length,
            })}
            <ChevronDown
              className={cn("size-3.5", open && "rotate-180")}
              aria-hidden
            />
          </button>
        ) : null}
      </div>
      <ul id={listId} className="captain-setup-rows" hidden={!open}>
        {steps.map((step) => {
          if (step.status === "skipped") {
            return <SkippedRow key={step.id} step={step} copy={copy} />;
          }
          if (step.status === "done") {
            return (
              <li key={step.id} className="captain-setup-rows__row">
                <span className="text-muted-foreground">
                  {stepTitle(step, copy, true)}
                </span>
                <span className="captain-setup-menu__meta">
                  {copy.activationDone}
                </span>
              </li>
            );
          }
          if (step.id === expandedId) {
            return (
              <li key={step.id} className="py-2">
                <OpenStep
                  step={step}
                  copy={copy}
                  onLater={() => skipActivationStep(step.id)}
                />
              </li>
            );
          }
          return (
            <li key={step.id}>
              <button
                type="button"
                className="captain-setup-rows__row captain-focus-ring captain-touch"
                onClick={() => onExpand(step.id)}
              >
                <span>{stepTitle(step, copy, false)}</span>
                <ChevronRight
                  className="size-4 text-muted-foreground"
                  aria-hidden
                />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Finish card: what is left is a peer list, no count and no done rows. */
function FinishLeftovers({
  steps,
  flush,
  copy,
  opened,
  onExpand,
}: {
  steps: ActivationChecklistStep[];
  /** No finish mark above: the caption starts at the card edge. */
  flush: boolean;
  copy: FamilyWealthCopy;
  opened: ActivationStepId | null;
  onExpand: (id: ActivationStepId) => void;
}) {
  const left = steps.filter((step) => step.status !== "done");
  if (left.length === 0) return null;
  const expandedId = resolveQuietOptionalId(steps, opened);
  return (
    <div className="mt-4 border-t border-border/40 pt-3">
      <p
        className={cn(
          "captain-type-meta text-muted-foreground",
          !flush && "captain-setup-card-indent",
        )}
      >
        {copy.activationOptionalQuiet}
      </p>
      <ol className="captain-setup-rail">
        {left.map((step) =>
          step.status === "skipped" ? (
            <CompactStep
              key={step.id}
              title={stepTitle(step, copy, false)}
              skipped
              action={copy.activationUnskip}
              onOpen={() => unskipActivationStep(step.id)}
            />
          ) : step.id === expandedId ? (
            <QuietExpandedStep key={step.id} step={step} copy={copy} />
          ) : (
            <CompactStep
              key={step.id}
              title={stepTitle(step, copy, false)}
              onOpen={() => onExpand(step.id)}
            />
          ),
        )}
      </ol>
    </div>
  );
}

function CompactStep({
  title,
  onOpen,
  skipped = false,
  action,
}: {
  title: string;
  onOpen: () => void;
  skipped?: boolean;
  /** Visible side action. Skipped rows restore instead of opening. */
  action?: string;
}) {
  return (
    <li className="captain-setup-rail__item">
      <button
        type="button"
        className="captain-setup-rail__row captain-setup-rail__row--line captain-focus-ring captain-touch"
        aria-label={skipped && action ? `${title}. ${action}` : undefined}
        onClick={onOpen}
      >
        <span
          className={cn(
            "captain-setup-mark",
            skipped && "captain-setup-mark--aside",
          )}
          aria-hidden
        />
        <span
          className={cn(
            "captain-setup-rail__label",
            skipped && "captain-setup-rail__label--settled",
          )}
        >
          {title}
        </span>
        {action ? (
          <span className="captain-setup-menu__meta">{action}</span>
        ) : null}
      </button>
    </li>
  );
}
