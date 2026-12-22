"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { SavingsGoalRing } from "@/components/captain/budget/savings-goal-ring";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  bridgeGoalGreenShare,
  bridgeGoalIsNear,
  bridgeGoalRingColor,
} from "@/lib/captain/bridge/bridge-goal-progress-shared";
import type { SavingsGoalCard } from "@/lib/captain/budget/savings-goals-shared";
import {
  formatMoney,
  formatPercentPoints,
} from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

/** Three rings across. The rest stay on Sparziele. */
export const BRIDGE_GOAL_MONITOR_LIMIT = 3;

const RING_SIZE = 88;
const RING_STROKE = 7;
/** Haushalt dashboard card: one goal per row in the narrow column. */
const COMPACT_RING_SIZE = 64;
const COMPACT_RING_STROKE = 6;

function splitOnce(template: string, token: string): [string, string] {
  const index = template.indexOf(token);
  if (index < 0) return [template, ""];
  return [template.slice(0, index), template.slice(index + token.length)];
}

function rawTemplate(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function goalsHref(person: string | null): string {
  if (!person) return "/budget/goals";
  return `/budget/goals?person=${encodeURIComponent(person)}`;
}

function MoneyBits({ template, amount }: { template: string; amount: string }) {
  const [before, after] = splitOnce(template, "{amount}");
  return (
    <>
      {before}
      <FormattedAmount text={amount} className="whitespace-nowrap" />
      {after}
    </>
  );
}

function GoalRingCell({
  goal,
  href,
  amountsHidden,
  compact = false,
}: {
  goal: SavingsGoalCard;
  href: string;
  amountsHidden: boolean;
  /**
   * Haushalt dashboard card: a smaller ring that turns from gold to green
   * as the goal comes closer, and a green wash when nearly there.
   */
  compact?: boolean;
}) {
  const t = useTranslations("pages.savingsGoals");
  const formatLocale = useFormatLocale();
  const percentText = formatPercentPoints(goal.percent, formatLocale, 0);
  const currentText = formatMoney(
    goal.current,
    goal.currency,
    true,
    formatLocale,
  );
  const targetText = formatMoney(
    goal.target,
    goal.currency,
    true,
    formatLocale,
  );
  const gap = Math.max(0, Math.round((goal.target - goal.current) * 100) / 100);
  const gapText = formatMoney(gap, goal.currency, true, formatLocale);
  const showRemaining =
    goal.status === "on_track" && !goal.balanceIncomplete && gap > 0;
  const tone =
    goal.status === "reached"
      ? "positive"
      : goal.status === "date_passed"
        ? "muted"
        : "gold";
  const balanceTemplate = rawTemplate(t.raw("currentOfTarget"));
  const [beforeCurrent, rest] = splitOnce(balanceTemplate, "{current}");
  const [between, afterTarget] = splitOnce(rest, "{target}");
  const green = compact ? bridgeGoalGreenShare(goal.percent, goal.status) : 0;
  const near = compact && bridgeGoalIsNear(goal.percent, goal.status);

  return (
    <Link
      href={href}
      data-bridge-goal={goal.status}
      data-near={near ? "1" : undefined}
      className="bridge-goal-monitor__cell captain-focus-ring"
    >
      <SavingsGoalRing
        percent={goal.percent}
        tone={tone}
        size={compact ? COMPACT_RING_SIZE : RING_SIZE}
        stroke={compact ? COMPACT_RING_STROKE : RING_STROKE}
        color={
          compact && goal.status !== "date_passed"
            ? bridgeGoalRingColor(green)
            : null
        }
        // A percentage is not an amount: ring and % stay
        // visible with the eye on; the ring is named "{name}, N Prozent".
        pacePercent={goal.pacePercent}
        label={t("ringLabel", { name: goal.name, percent: goal.percent })}
      >
        <span className="max-w-full" aria-hidden>
          <FormattedAmount
            text={percentText}
            zero="figure"
            className={cn(
              "font-semibold leading-none",
              compact ? "text-sm" : "text-xl",
            )}
          />
        </span>
      </SavingsGoalRing>
      <div className="bridge-goal-monitor__body">
        <p className="bridge-goal-monitor__name">{goal.name}</p>
        <p className="bridge-goal-monitor__copy">
          {amountsHidden ? (
            <BridgePrivacyDots
              text={`${currentText} ${between.trim()} ${targetText}`}
            />
          ) : (
            <>
              {beforeCurrent}
              <FormattedAmount
                text={currentText}
                className="whitespace-nowrap"
              />
              {between}
              <FormattedAmount
                text={targetText}
                className="whitespace-nowrap"
              />
              {afterTarget}
            </>
          )}
        </p>
        {goal.balanceIncomplete ? (
          <p className="captain-type-meta text-muted-foreground">
            {t("incomplete")}
          </p>
        ) : null}
        {goal.status === "reached" ? (
          <span className="bridge-goal-monitor__pill bridge-goal-monitor__pill--met">
            {t("reached")}
          </span>
        ) : goal.status === "date_passed" ? (
          <span className="bridge-goal-monitor__pill">{t("datePassed")}</span>
        ) : showRemaining ? (
          <span
            className={cn(
              "bridge-goal-monitor__pill",
              compact
                ? "bridge-goal-card__left"
                : "bridge-goal-monitor__pill--left",
            )}
          >
            {amountsHidden ? (
              <BridgePrivacyDots text={gapText} />
            ) : (
              <MoneyBits
                template={rawTemplate(t.raw("remaining"))}
                amount={gapText}
              />
            )}
          </span>
        ) : null}
      </div>
    </Link>
  );
}

/**
 * Savings goals on the Haushalt dashboard, beside the Saldo chart: up to
 * three, one per row (`card`). Nothing when there is no goal.
 */
export function BridgeGoalMonitor({
  goals,
  person = null,
  variant = "rings",
}: {
  goals: readonly SavingsGoalCard[];
  person?: string | null;
  /** `card`: one goal per row in its own card, for the narrow dashboard column. */
  variant?: "rings" | "card";
}) {
  const t = useTranslations("pages.savingsGoals");
  const all = useTranslations("bridge.kpi");
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const shown = goals.slice(0, BRIDGE_GOAL_MONITOR_LIMIT);
  if (shown.length === 0) return null;
  const href = goalsHref(person);
  const more = goals.length > shown.length;

  if (variant === "card") {
    return (
      <section
        className="bridge-dashboard-card bridge-goal-card"
        aria-labelledby="bridge-goal-monitor-heading"
        data-testid="bridge-goal-monitor"
        data-variant="card"
      >
        <div className="bridge-goal-card__head">
          <h3 className="bridge-dash-title" id="bridge-goal-monitor-heading">
            {t("title")}
          </h3>
          <Link
            href={href}
            data-testid="bridge-goal-monitor-all"
            className="bridge-recent-activity-link bridge-recent-activity-link--all captain-focus-ring"
          >
            {all("accountsAll")}
          </Link>
        </div>
        <div className="bridge-goal-card__list">
          {shown.map((goal) => (
            <GoalRingCell
              key={goal.id}
              goal={goal}
              href={href}
              amountsHidden={amountsHidden}
              compact
            />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section
      className="bridge-chapter bridge-chapter--goals"
      aria-labelledby="bridge-goal-monitor-heading"
      data-testid="bridge-goal-monitor"
    >
      <div className="bridge-instrument-header w-full">
        <div className="bridge-instrument-header__copy">
          <p
            className="bridge-section-label bridge-instrument-header__title"
            id="bridge-goal-monitor-heading"
          >
            {t("title")}
          </p>
          <p className="bridge-instrument-header__subtitle">
            {t("budgetLink")}
          </p>
        </div>
        {more ? (
          <Link
            href={href}
            data-testid="bridge-goal-monitor-all"
            className="bridge-instrument-header__mode bridge-recent-activity-link bridge-recent-activity-link--all captain-focus-ring"
          >
            {all("accountsAll")}
          </Link>
        ) : null}
      </div>
      <div className="bridge-goal-monitor__grid" data-count={shown.length}>
        {shown.map((goal) => (
          <GoalRingCell
            key={goal.id}
            goal={goal}
            href={href}
            amountsHidden={amountsHidden}
          />
        ))}
      </div>
    </section>
  );
}

/**
 * No goal yet, on the Haushalt dashboard (2026-12-21): the card says what a
 * goal is for and opens Sparziele, instead of an empty column.
 */
export function BridgeGoalEmptyCard({
  person = null,
}: {
  person?: string | null;
}) {
  const t = useTranslations("pages.savingsGoals");
  const charts = useBridgeCopy().charts;
  return (
    <section
      className="bridge-dashboard-card bridge-goal-card bridge-goal-card--empty"
      aria-labelledby="bridge-goal-empty-heading"
      data-testid="bridge-goal-empty"
    >
      <div className="bridge-goal-card__head">
        <h3 className="bridge-dash-title" id="bridge-goal-empty-heading">
          {t("title")}
        </h3>
      </div>
      <p className="bridge-goal-card__empty-text">{charts.goalsEmptyText}</p>
      <Link
        href={goalsHref(person)}
        className="bridge-recent-activity-link bridge-recent-activity-link--all captain-focus-ring"
      >
        {charts.goalsEmptyCta} ›
      </Link>
    </section>
  );
}
