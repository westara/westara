"use client";

import { Check, ChevronRight, Landmark } from "lucide-react";
import Link from "next/link";
import { type CSSProperties, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { dispatchBankAisConnect } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import {
  ACTIVATION_FETCH_HAND_HREF,
  type ActivationChecklistModel,
  type ActivationChecklistStep,
  type ActivationStepId,
  buildActivationUpgradeHref,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  postSetupChecklistAction,
  skipActivationStep,
  unskipActivationStep,
} from "@/lib/captain/bridge/bridge-activation-client-shared";
import {
  type SetupMenuStep,
  setupMenuSteps,
} from "@/lib/captain/bridge/bridge-activation-menu-shared";
import {
  getFirstBalanceAsk,
  getServerFirstBalanceAsk,
  subscribeFirstBalanceAsk,
} from "@/lib/captain/bridge/first-balance-ask-client";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { formatFamilyWealthMessage } from "@/lib/captain/core/family-wealth-copy-loader";

import { cn } from "@/lib/utils";

/** The popover and the phone sheet are gone after this. */
const MENU_CLOSE_MS = 320;

type CaptainSetupMenuProps = {
  model: ActivationChecklistModel;
  copy: FamilyWealthCopy;
  progressLabel: string;
  /** Popover clips its own list. The phone sheet scrolls as a whole. */
  clip?: boolean;
  onOpenOverview: () => void;
  onNavigate: () => void;
};

function stepTitle(
  step: ActivationChecklistStep,
  copy: FamilyWealthCopy,
  done = false,
): string {
  if (done) {
    switch (step.id) {
      case "setup-accounts":
        return copy.activationStepAccountsDoneTitle;
      case "fetch-activity":
        return copy.activationFetchDoneTitle;
      case "plan-budget":
        return copy.activationBudgetDoneTitle;
      case "broker-holdings":
        return copy.activationBrokerDoneTitle;
      default:
        break;
    }
  }
  switch (step.id) {
    case "setup-accounts":
      return copy.activationStepAccountsTitle;
    case "fetch-activity":
      return copy.activationFetchTitle;
    case "plan-budget":
      return copy.activationBudgetTitle;
    case "broker-holdings":
      return copy.activationStepBrokerTitle;
    case "btc-watch":
      return copy.activationStepBtcTitle;
    case "invite-family":
      return copy.activationStepInviteFamilyTitle;
    case "open-banking":
      return copy.activationStepOpenBankingTitle;
    case "connect-bank":
      return copy.activationStepBankTitle;
    case "household-name":
      return copy.activationStepHouseholdNameTitle;
    default:
      return step.id;
  }
}

function stepBenefit(
  step: ActivationChecklistStep,
  copy: FamilyWealthCopy,
): string {
  switch (step.id) {
    case "setup-accounts":
      return copy.activationStepAccountsDesc;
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
    case "open-banking":
      return step.status === "plan_locked"
        ? copy.activationStepOpenBankingPlanDesc
        : copy.activationStepOpenBankingDesc;
    case "connect-bank":
      return copy.activationStepBankDesc;
    case "household-name":
      return copy.activationStepHouseholdNameDesc;
    default:
      return "";
  }
}

function planBadge(
  step: ActivationChecklistStep,
  copy: FamilyWealthCopy,
): string | null {
  if (step.status !== "plan_locked" || !step.planLock) return null;
  return step.planLock.highlightPlan === "saas_family"
    ? copy.activationPlanBadgeFamily
    : copy.activationPlanBadgeSolo;
}

function recordCta(stepId: ActivationStepId): void {
  postSetupChecklistAction({ action: "cta", stepId });
}

/**
 * Einrichten menu. Open work first, then settled steps as one-line checks.
 * Dashed marks, one hairline, one expanded next step.
 */
export function CaptainSetupMenu({
  model,
  copy,
  progressLabel,
  clip = false,
  onOpenOverview,
  onNavigate,
}: CaptainSetupMenuProps) {
  const rows = setupMenuSteps(model.steps);
  const byId = new Map(model.steps.map((step) => [step.id, step]));
  const mainRows = rows.filter((row) => !(row.optional && row.role === "open"));
  const optionalRows = rows.filter(
    (row) => row.optional && row.role === "open",
  );
  const [optionalOpen, setOptionalOpen] = useState(false);
  const answerBalance = useSyncExternalStore(
    subscribeFirstBalanceAsk,
    getFirstBalanceAsk,
    getServerFirstBalanceAsk,
  );
  const { goalTotal, goalCompleted } = model;
  const ratio = goalTotal > 0 ? goalCompleted / goalTotal : 0;

  return (
    <div
      className={cn("captain-setup-menu", clip && "captain-setup-menu--clip")}
      data-testid="captain-setup-menu"
    >
      <div className="captain-setup-menu__head">
        <b className="captain-setup-menu__title">{copy.activationTitle}</b>
      </div>
      {progressLabel ? (
        <p className="captain-setup-menu__goal captain-type-meta">
          {progressLabel}
        </p>
      ) : null}
      {goalTotal > 0 ? (
        <div
          className="captain-setup-menu__bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={goalTotal}
          aria-valuenow={goalCompleted}
          aria-label={progressLabel}
        >
          <span style={{ "--setup-ratio": String(ratio) } as CSSProperties} />
        </div>
      ) : null}

      {mainRows.length === 0 && optionalRows.length === 0 ? (
        <p className="captain-setup-menu__empty">
          {copy.activationCompleteTitle}
        </p>
      ) : mainRows.length > 0 ? (
        <ol className="captain-setup-menu__list" data-count={mainRows.length}>
          {mainRows.map((row) => {
            const step = byId.get(row.id);
            if (!step) return null;
            if (row.role === "next") {
              return (
                <NextStep
                  key={row.id}
                  step={step}
                  row={row}
                  copy={copy}
                  onNavigate={onNavigate}
                  answerBalance={
                    row.id === "setup-accounts" ? answerBalance : null
                  }
                />
              );
            }
            if (row.role === "done") {
              return (
                <DoneStep
                  key={row.id}
                  step={step}
                  row={row}
                  copy={copy}
                  onNavigate={onNavigate}
                />
              );
            }
            return (
              <OpenStep
                key={row.id}
                step={step}
                row={row}
                copy={copy}
                onNavigate={onNavigate}
                quiet
              />
            );
          })}
        </ol>
      ) : null}

      {optionalRows.length > 0 ? (
        <div>
          <button
            type="button"
            className="captain-setup-menu__optional captain-focus-ring captain-touch"
            aria-expanded={optionalOpen}
            onClick={() => setOptionalOpen((open) => !open)}
          >
            {formatFamilyWealthMessage(copy.activationOptionalCount, {
              count: optionalRows.length,
            })}
          </button>
          {optionalOpen ? (
            <ol className="captain-setup-menu__list">
              {optionalRows.map((row) => {
                const step = byId.get(row.id);
                if (!step) return null;
                return (
                  <OpenStep
                    key={row.id}
                    step={step}
                    row={row}
                    copy={copy}
                    onNavigate={onNavigate}
                  />
                );
              })}
            </ol>
          ) : null}
        </div>
      ) : null}

      {model.bankHint === "upgrade" ? (
        <div className="captain-setup-menu__extra">
          <Link
            href={buildActivationUpgradeHref({
              feature: "bank_open_banking",
              highlightPlan: "saas_pro",
              checkoutSource: "setup_open_banking",
            })}
            className="captain-setup-menu__row captain-setup-menu__row--action captain-focus-ring"
            onClick={onNavigate}
          >
            <span
              className="captain-setup-menu__mark captain-setup-menu__mark--icon"
              aria-hidden
            >
              <Landmark className="size-4" strokeWidth={1.75} />
            </span>
            <span className="captain-setup-menu__body">
              <span className="captain-setup-menu__lead">
                <span className="captain-setup-menu__label captain-setup-menu__label--done">
                  {copy.activationBankHintUpgrade}
                </span>
                <ChevronRight
                  className="size-3.5 shrink-0 text-muted-foreground/60"
                  aria-hidden
                />
              </span>
            </span>
          </Link>
        </div>
      ) : model.bankHint === "connect" ? (
        <div className="captain-setup-menu__extra">
          <button
            type="button"
            className="captain-setup-menu__row captain-setup-menu__row--action captain-focus-ring"
            onClick={() => {
              onNavigate();
              dispatchBankAisConnect({ returnTo: "setup" });
            }}
          >
            <span
              className="captain-setup-menu__mark captain-setup-menu__mark--icon"
              aria-hidden
            >
              <Landmark className="size-4" strokeWidth={1.75} />
            </span>
            <span className="captain-setup-menu__body">
              <span className="captain-setup-menu__lead">
                <span className="captain-setup-menu__label captain-setup-menu__label--done">
                  {copy.activationStepOpenBankingCta}
                </span>
                <ChevronRight
                  className="size-3.5 shrink-0 text-muted-foreground/60"
                  aria-hidden
                />
              </span>
            </span>
          </button>
        </div>
      ) : null}

      <div className="captain-setup-menu__foot">
        <button
          type="button"
          className="captain-setup-menu__overview captain-focus-ring"
          data-testid="captain-setup-menu-overview"
          onClick={onOpenOverview}
        >
          <span>{copy.activationResumeCta}</span>
          <ChevronRight
            className="size-3.5 shrink-0 text-muted-foreground/60"
            aria-hidden
          />
        </button>
      </div>
    </div>
  );
}

function NextStep({
  step,
  row,
  copy,
  onNavigate,
  answerBalance,
}: {
  step: ActivationChecklistStep;
  row: SetupMenuStep;
  copy: FamilyWealthCopy;
  onNavigate: () => void;
  /** The card on this page asks for the first balance: ask the same here. */
  answerBalance: (() => void) | null;
}) {
  const benefit = answerBalance ? "" : stepBenefit(step, copy);
  const badge = planBadge(step, copy);
  return (
    <li className="captain-setup-menu__item">
      <div className="captain-setup-menu__row captain-setup-menu__row--next">
        <span
          className="captain-setup-menu__mark captain-setup-menu__mark--next"
          aria-hidden
        />
        <div className="captain-setup-menu__body">
          <div className="captain-setup-menu__lead">
            <p className="captain-setup-menu__label">
              {answerBalance
                ? copy.activationFirstBalanceTitle
                : stepTitle(step, copy)}
            </p>
            {row.optional ? (
              <span className="captain-setup-menu__meta">
                {badge ?? copy.activationOptionalBadge}
              </span>
            ) : badge ? (
              <span className="captain-setup-menu__meta">{badge}</span>
            ) : null}
          </div>
          {benefit ? (
            <p className="captain-setup-menu__benefit captain-type-meta">
              {benefit}
            </p>
          ) : null}
          {answerBalance ? (
            <div className="captain-setup-menu__actions">
              <Button
                variant="gold"
                type="button"
                className="captain-touch h-11 px-3.5"
                data-testid={`captain-setup-menu-step-${step.id}`}
                onClick={() => {
                  onNavigate();
                  // After the menu has given the focus back to its button.
                  window.setTimeout(answerBalance, MENU_CLOSE_MS);
                }}
              >
                {copy.activationOpenCta}
              </Button>
              <LaterButton stepId={step.id} copy={copy} />
            </div>
          ) : (
            <NextActions step={step} copy={copy} onNavigate={onNavigate} />
          )}
        </div>
      </div>
    </li>
  );
}

function DoneStep({
  step,
  row,
  copy,
  onNavigate,
}: {
  step: ActivationChecklistStep;
  row: SetupMenuStep;
  copy: FamilyWealthCopy;
  onNavigate: () => void;
}) {
  const skipped = step.status === "skipped";
  const label = stepTitle(step, copy, !skipped);
  const body = (
    <>
      <span
        className={cn(
          "captain-setup-menu__mark",
          skipped
            ? "captain-setup-menu__mark--aside"
            : "captain-setup-menu__mark--done",
        )}
        aria-hidden
      >
        {skipped ? null : <Check strokeWidth={2.75} />}
      </span>
      <span className="captain-setup-menu__body">
        <span className="captain-setup-menu__lead">
          <span className="captain-setup-menu__label captain-setup-menu__label--done">
            {label}
          </span>
          <span className="captain-setup-menu__meta">
            {skipped ? copy.activationUnskip : copy.activationDone}
          </span>
        </span>
      </span>
    </>
  );

  if (skipped) {
    return (
      <li className="captain-setup-menu__item">
        <button
          type="button"
          className="captain-setup-menu__row captain-focus-ring"
          aria-label={`${label}. ${copy.activationUnskip}`}
          data-testid={`captain-setup-menu-step-${step.id}`}
          onClick={() => unskipActivationStep(step.id)}
        >
          {body}
        </button>
      </li>
    );
  }

  if (!row.href) {
    return (
      <li className="captain-setup-menu__item captain-setup-menu__item--done">
        <div className="captain-setup-menu__row captain-setup-menu__row--static captain-setup-menu__row--done">
          {body}
        </div>
      </li>
    );
  }

  return (
    <li className="captain-setup-menu__item captain-setup-menu__item--done">
      <Link
        href={row.href}
        className="captain-setup-menu__row captain-setup-menu__row--done captain-focus-ring"
        data-testid={`captain-setup-menu-step-${step.id}`}
        onClick={onNavigate}
      >
        {body}
      </Link>
    </li>
  );
}

function OpenStep({
  step,
  row,
  copy,
  onNavigate,
  quiet = false,
}: {
  step: ActivationChecklistStep;
  row: SetupMenuStep;
  copy: FamilyWealthCopy;
  onNavigate: () => void;
  /** Later required step: open to press, in a quieter weight. */
  quiet?: boolean;
}) {
  const badge = planBadge(step, copy);
  const label = stepTitle(step, copy);
  const meta = row.optional ? (badge ?? copy.activationOptionalBadge) : badge;
  const body = (
    <>
      <span className="captain-setup-menu__mark" aria-hidden />
      <span className="captain-setup-menu__body">
        <span className="captain-setup-menu__lead">
          <span
            className={cn(
              "captain-setup-menu__label",
              quiet && "captain-setup-menu__label--done",
            )}
          >
            {label}
          </span>
          {meta ? (
            <span className="captain-setup-menu__meta">{meta}</span>
          ) : null}
          {row.opensBank || row.href ? (
            <ChevronRight
              className="size-3.5 shrink-0 self-center text-muted-foreground/60"
              aria-hidden
            />
          ) : null}
        </span>
      </span>
    </>
  );

  if (row.opensBank) {
    return (
      <li className="captain-setup-menu__item">
        <button
          type="button"
          className="captain-setup-menu__row captain-focus-ring"
          data-testid={`captain-setup-menu-step-${step.id}`}
          onClick={() => {
            recordCta(step.id);
            onNavigate();
            dispatchBankAisConnect({ returnTo: "setup" });
          }}
        >
          {body}
        </button>
      </li>
    );
  }

  if (!row.href) {
    return (
      <li className="captain-setup-menu__item">
        <div className="captain-setup-menu__row">{body}</div>
      </li>
    );
  }

  return (
    <li className="captain-setup-menu__item">
      <Link
        href={row.href}
        className="captain-setup-menu__row captain-focus-ring"
        data-testid={`captain-setup-menu-step-${step.id}`}
        onClick={() => {
          recordCta(step.id);
          onNavigate();
        }}
      >
        {body}
      </Link>
    </li>
  );
}

function NextActions({
  step,
  copy,
  onNavigate,
}: {
  step: ActivationChecklistStep;
  copy: FamilyWealthCopy;
  onNavigate: () => void;
}) {
  if (step.id === "fetch-activity") {
    return <FetchActions step={step} copy={copy} onNavigate={onNavigate} />;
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
            : step.id === "open-banking"
              ? copy.activationStepOpenBankingCta
              : step.id === "invite-family"
                ? copy.activationStepInviteFamilyCta
                : copy.activationOpenCta;
  const variant = step.status === "plan_locked" ? "outline" : "gold";
  const upgradeLabel =
    step.status === "plan_locked" ? copy.activationUpgradeCta : label;

  if (step.status !== "plan_locked" && activationOpensBank(step)) {
    return (
      <div className="captain-setup-menu__actions">
        <Button
          variant="gold"
          type="button"
          className="captain-touch h-11 px-3.5"
          data-testid={`captain-setup-menu-step-${step.id}`}
          onClick={() => {
            recordCta(step.id);
            onNavigate();
            dispatchBankAisConnect({ returnTo: "setup" });
          }}
        >
          {label}
        </Button>
        <LaterButton stepId={step.id} copy={copy} />
      </div>
    );
  }

  return (
    <div className="captain-setup-menu__actions">
      {step.href ? (
        <Button
          variant={variant}
          className="captain-touch h-11 px-3.5"
          data-testid={`captain-setup-menu-step-${step.id}`}
          render={
            <Link
              href={step.href}
              onClick={() => {
                recordCta(step.id);
                onNavigate();
              }}
            />
          }
        >
          {upgradeLabel}
        </Button>
      ) : null}
      {step.id === "broker-holdings" && step.secondaryHref ? (
        <Link
          href={step.secondaryHref}
          className="captain-setup-menu__quiet captain-focus-ring"
          onClick={() => {
            recordCta(step.id);
            onNavigate();
          }}
        >
          {copy.activationStepBrokerSecondaryCta}
        </Link>
      ) : null}
      <LaterButton stepId={step.id} copy={copy} />
    </div>
  );
}

function LaterButton({
  stepId,
  copy,
}: {
  stepId: ActivationStepId;
  copy: FamilyWealthCopy;
}) {
  return (
    <button
      type="button"
      className="captain-setup-menu__quiet captain-focus-ring"
      onClick={() => skipActivationStep(stepId)}
    >
      {copy.activationLater}
    </button>
  );
}

function activationOpensBank(step: ActivationChecklistStep): boolean {
  return step.id !== "fetch-activity" && step.id === "open-banking";
}

function FetchActions({
  step,
  copy,
  onNavigate,
}: {
  step: ActivationChecklistStep;
  copy: FamilyWealthCopy;
  onNavigate: () => void;
}) {
  return (
    <div className="captain-setup-menu__actions w-full">
      <Button
        variant="gold"
        className="captain-touch h-11 px-3.5"
        data-testid={`captain-setup-menu-step-${step.id}`}
        render={
          <Link
            href={step.href}
            onClick={() => {
              recordCta(step.id);
              onNavigate();
            }}
          />
        }
      >
        {copy.activationFetchImportCta}
      </Button>
      <Link
        href={ACTIVATION_FETCH_HAND_HREF}
        className="captain-setup-menu__quiet captain-focus-ring"
        onClick={() => {
          recordCta(step.id);
          onNavigate();
        }}
      >
        {copy.activationFetchHandCta}
      </Link>
      <LaterButton stepId={step.id} copy={copy} />
    </div>
  );
}
