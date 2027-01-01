"use client";

import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useId,
  useSyncExternalStore,
} from "react";

import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { CaptainHelpInfotip } from "@/components/captain/captain-help-infotip";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import {
  bridgeHouseholdHeroArcs,
  bridgeHouseholdHeroModel,
  bridgeHouseholdNetTone,
} from "@/lib/captain/bridge/bridge-household-hero-shared";
import {
  readBridgeHouseholdCategoryHighlight,
  resolveHouseholdTachoCategoryTint,
  subscribeBridgeHouseholdCategoryHighlight,
  summarizeHouseholdTachoSegment,
  writeBridgeHouseholdCategoryHighlight,
} from "@/lib/captain/bridge/bridge-household-highlight-shared";
import type { BridgePlanGauge as BridgePlanGaugeData } from "@/lib/captain/bridge/bridge-plan-gauge-shared";
import { formatPercentPoints } from "@/lib/captain/core/formatters";
import { formatMessage } from "@/lib/i18n/message-format";
import { cn } from "@/lib/utils";

/** Half ring over the top: centre (110, 104), radius 86, in a 220 × 118 box. */
const ARC = "M24 104 A86 86 0 0 1 196 104";
/** Paper between two category segments, as a share of the ring. */
const GAP = 0.006;

function dash(length: number): string {
  return `${Math.max(length, 0.002)} 2`;
}

function arcPoint(fraction: number, radius: number) {
  const angle = Math.PI - Math.PI * fraction;
  return {
    x: 110 + radius * Math.cos(angle),
    y: 104 - radius * Math.sin(angle),
  };
}

/**
 * Haushalt dashboard, the answer first (2026-12-21, mockup E): the
 * month's Saldo as the one big number, what came in and went out as two
 * bars, and beside it how much of the plan is spent. The half ring is the
 * website's household book, kept warm („too white“): the
 * categories in gold shades, the free part of the plan in green. It runs
 * on to 125 % with a mark where the plan ends, so an overspend shows as
 * its own hatched stretch. A one-line key names the shades.
 */
export function BridgeHouseholdHero({
  monthName,
  asOfLabel = null,
  net,
  income,
  spend,
  planned = null,
  monthClosed = false,
  gauge = null,
  partLabel,
  netHref,
  planHref = null,
  incomeHref,
  spendHref,
  amountsHidden,
  onAmountsHiddenChange,
  explain = null,
  footer = null,
}: {
  /** „Dezember“ — names the month in „Saldo im …“. */
  monthName: string;
  /** „bis 21.12.“ while the month is open. */
  asOfLabel?: string | null;
  net: number;
  income: number;
  spend: number;
  /** The month's spending plan; null hides the gauge. */
  planned?: number | null;
  /**
   * A closed month shows its Saldo in the app's gain / loss tones (as
   * Vermögen); an open month stays ink: mid-month a minus is often timing.
   */
  monthClosed?: boolean;
  /** The category split of the spending (gold shades), from the plan gauge. */
  gauge?: BridgePlanGaugeData | null;
  /** Names a gauge part for the key („Miete“, „Rest“). */
  partLabel: (key: string) => string;
  /** The month's bookings, as the Saldo figure always opened. */
  netHref: string;
  /** Without a plan, the gauge's place says how to make one (2026-12-21). */
  planHref?: string | null;
  incomeHref: string;
  spendHref: string;
  amountsHidden: boolean;
  /**
   * The same eye as on Vermögen (2026-12-22): amounts hidden there stayed
   * hidden here with nothing to tap to show them again.
   */
  onAmountsHiddenChange?: (hidden: boolean) => void;
  /** „Was steckt dahinter?“ inside the ⓘ: one help spot, not two icons. */
  explain?: ReactNode;
  /** The week's hint lines under the answer. */
  footer?: ReactNode;
}) {
  const bridgeCopy = useBridgeCopy();
  const charts = bridgeCopy.charts;
  const tCommon = useTranslations("common");
  const about = (label: string) =>
    formatMessage(tCommon.raw("aboutLabel") as string, { label });
  const help = (label: string, text: string, footer: ReactNode = null) => (
    <CaptainHelpInfotip
      ariaLabel={about(label)}
      help={text}
      side="bottom"
      align="start"
      triggerClassName="bridge-hh-help captain-touch"
      iconClassName="size-4"
      contentClassName="max-w-[17rem]"
      footer={footer}
    />
  );
  const netTone = bridgeHouseholdNetTone({ net, monthClosed, amountsHidden });
  const { money, signed, formatLocale } = useFormatBaseMoney();
  const model = bridgeHouseholdHeroModel({ income, spend, planned });

  const netText = signed(net);
  const incomeText = money(Math.abs(income));
  const spendText = money(Math.abs(spend));
  const figure = (text: string) =>
    amountsHidden ? (
      <BridgePrivacyDots text={text} />
    ) : (
      <FormattedAmount text={text} />
    );

  const plan = model.plan;
  const hatchId = `bridge-hh-hatch-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const arcs =
    plan != null
      ? bridgeHouseholdHeroArcs(
          gauge ?? {
            share: plan.share,
            end: Math.min(plan.share, 1),
            parts: [
              {
                key: "__spend",
                start: 0,
                length: Math.min(plan.share, 1),
                tone: 0,
              },
            ],
          },
        )
      : null;
  const keyParts =
    arcs?.parts.filter((part) => part.key !== "__spend").slice(0, 5) ?? [];
  const hoveredCategoryKey = useSyncExternalStore(
    subscribeBridgeHouseholdCategoryHighlight,
    readBridgeHouseholdCategoryHighlight,
    () => null,
  );
  useEffect(() => {
    if (amountsHidden) {
      writeBridgeHouseholdCategoryHighlight(null);
    }
  }, [amountsHidden]);
  const clearIfActive = (key: string) => {
    if (
      readBridgeHouseholdCategoryHighlight()?.toLowerCase() ===
      key.toLowerCase()
    ) {
      writeBridgeHouseholdCategoryHighlight(null);
    }
  };
  const activePart =
    !amountsHidden && hoveredCategoryKey && arcs
      ? (arcs.parts.find(
          (part) =>
            part.key !== "__spend" &&
            part.key.trim().toLowerCase() ===
              hoveredCategoryKey.trim().toLowerCase(),
        ) ?? null)
      : null;
  const totalArcLength =
    arcs?.parts.reduce((sum, part) => sum + part.length, 0) ?? 0;
  const activeReadout =
    activePart != null
      ? summarizeHouseholdTachoSegment({
          partLength: activePart.length,
          totalLength: totalArcLength,
          spend,
          exactAmount: activePart.amount,
        })
      : null;
  const activeHoverTint =
    activePart != null
      ? resolveHouseholdTachoCategoryTint(activePart.key)
      : null;
  const planPctText =
    plan != null ? formatPercentPoints(plan.share * 100, formatLocale, 0) : "";
  const tickInner = plan != null ? arcPoint(plan.planMark, 72) : null;
  const tickOuter = plan != null ? arcPoint(plan.planMark, 100) : null;

  return (
    <section
      className={cn(
        "bridge-dashboard-card bridge-hh-hero",
        plan == null && !planHref && "bridge-hh-hero--no-plan",
      )}
      aria-labelledby="bridge-hh-hero-label"
      data-bridge-household-hero=""
    >
      <div className="bridge-hh-hero__answer">
        <p className="bridge-hh-hero__label">
          <span id="bridge-hh-hero-label">
            {charts.heroNetLabel(monthName)}
          </span>
          {asOfLabel ? (
            <span className="bridge-hh-hero__asof">· {asOfLabel}</span>
          ) : null}
          <span className="bridge-hh-hero__tools">
            {onAmountsHiddenChange ? (
              <button
                type="button"
                className="bridge-wealth-hero__eye bridge-hh-hero__eye captain-focus-ring"
                aria-pressed={amountsHidden}
                aria-label={
                  amountsHidden
                    ? bridgeCopy.kpi.showAmount
                    : bridgeCopy.kpi.hideAmount
                }
                onClick={() => onAmountsHiddenChange(!amountsHidden)}
              >
                {amountsHidden ? (
                  <EyeOff className="size-4" aria-hidden />
                ) : (
                  <Eye className="size-4" aria-hidden />
                )}
              </button>
            ) : null}
            {help(charts.cashflowNet, charts.heroNetHelp, explain)}
          </span>
        </p>
        <p className="bridge-hh-hero__net" data-tone={netTone}>
          <Link
            href={netHref}
            className="bridge-hh-hero__net-link captain-focus-ring"
          >
            {amountsHidden ? (
              <BridgePrivacyDots text={netText} />
            ) : (
              <FormattedAmount text={netText} surface="hero" zero="figure" />
            )}
          </Link>
        </p>
        <div className="bridge-hh-hero__flow">
          {(
            [
              {
                key: "income",
                label: charts.cashflowIncome,
                text: incomeText,
                pct: model.incomePct,
                href: incomeHref,
              },
              {
                key: "spend",
                label: charts.cashflowSpend,
                text: spendText,
                pct: model.spendPct,
                href: spendHref,
              },
            ] as const
          ).map((row) => (
            <Link
              key={row.key}
              href={row.href}
              className="bridge-hh-hero__flow-row captain-focus-ring"
              data-flow={row.key}
            >
              <span className="bridge-hh-hero__flow-label">{row.label}</span>
              <span className="bridge-hh-hero__flow-bar" aria-hidden="true">
                {amountsHidden ? null : (
                  <span style={{ inlineSize: `${row.pct}%` }} />
                )}
              </span>
              <span className="bridge-hh-hero__flow-num">
                {figure(row.text)}
              </span>
            </Link>
          ))}
        </div>
      </div>

      {plan != null ? (
        <>
          <span className="bridge-hh-hero__sep" aria-hidden="true" />
          <div
            className="bridge-hh-hero__plan"
            data-bridge-plan-state={plan.over > 0 ? "over" : "within"}
            data-tacho-hover={activePart ? "1" : undefined}
            onPointerLeave={() => {
              writeBridgeHouseholdCategoryHighlight(null);
            }}
          >
            <div className="bridge-hh-hero__gauge">
              <svg viewBox="0 0 220 118" aria-hidden="true" focusable="false">
                <defs>
                  <pattern
                    id={hatchId}
                    width="5"
                    height="5"
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(40)"
                  >
                    <line
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="5"
                      className="bridge-hh-hero__hatch-line"
                    />
                  </pattern>
                </defs>
                <path className="bridge-hh-hero__track" d={ARC} />
                {amountsHidden || arcs == null ? null : (
                  <>
                    {arcs.parts.map((part, index) => {
                      const isActive = activePart?.key === part.key;
                      const isDimmed = activePart != null && !isActive;
                      const interactive = part.key !== "__spend";
                      return (
                        <path
                          key={part.key}
                          className="bridge-hh-hero__seg"
                          data-tone={part.tone}
                          data-active={isActive ? "1" : undefined}
                          data-dimmed={isDimmed ? "1" : undefined}
                          style={
                            isActive
                              ? ({
                                  "--hh-seg-hover-color":
                                    resolveHouseholdTachoCategoryTint(part.key),
                                } as CSSProperties)
                              : undefined
                          }
                          d={ARC}
                          pathLength={1}
                          strokeDasharray={dash(
                            index < arcs.parts.length - 1
                              ? part.length - GAP
                              : part.length,
                          )}
                          strokeDashoffset={-part.start}
                          onPointerEnter={
                            interactive
                              ? () =>
                                  writeBridgeHouseholdCategoryHighlight(
                                    part.key,
                                  )
                              : undefined
                          }
                          onPointerLeave={
                            interactive
                              ? () => clearIfActive(part.key)
                              : undefined
                          }
                        />
                      );
                    })}
                    {arcs.room ? (
                      <path
                        className="bridge-hh-hero__room"
                        data-dimmed={activePart != null ? "1" : undefined}
                        d={ARC}
                        pathLength={1}
                        strokeDasharray={dash(arcs.room.length - GAP)}
                        strokeDashoffset={-(arcs.room.start + GAP)}
                      />
                    ) : null}
                    {arcs.over ? (
                      <path
                        className="bridge-hh-hero__over"
                        data-dimmed={activePart != null ? "1" : undefined}
                        d={ARC}
                        pathLength={1}
                        stroke={`url(#${hatchId})`}
                        strokeDasharray={dash(arcs.over.length)}
                        strokeDashoffset={-arcs.over.start}
                      />
                    ) : null}
                  </>
                )}
                {tickInner && tickOuter ? (
                  <line
                    className="bridge-hh-hero__tick"
                    x1={tickInner.x}
                    y1={tickInner.y}
                    x2={tickOuter.x}
                    y2={tickOuter.y}
                  />
                ) : null}
              </svg>
              {activePart && activeReadout && !amountsHidden ? (
                <span className="bridge-hh-hero__pct bridge-hh-hero__pct--active">
                  <span className="bridge-hh-hero__pct-name">
                    {partLabel(activePart.key)}
                  </span>
                  <span className="bridge-hh-hero__pct-val">
                    <FormattedAmount text={money(activeReadout.amount)} />
                  </span>
                  <span
                    className="bridge-hh-hero__pct-share"
                    style={
                      activeHoverTint
                        ? ({ color: activeHoverTint } as CSSProperties)
                        : undefined
                    }
                  >
                    {formatPercentPoints(
                      activeReadout.sharePct,
                      formatLocale,
                      0,
                    )}
                  </span>
                </span>
              ) : (
                <span className="bridge-hh-hero__pct">
                  {amountsHidden ? (
                    <BridgePrivacyDots text={planPctText} dots="•••" />
                  ) : (
                    <FormattedAmount text={planPctText} />
                  )}
                </span>
              )}
            </div>
            <div className="bridge-hh-hero__plan-text">
              <p className="bridge-hh-hero__label">
                {charts.heroPlanLabel}
                {help(charts.heroPlanLabel, charts.heroPlanHelp)}
              </p>
              <p className="bridge-hh-hero__plan-fig">
                {amountsHidden ? (
                  <BridgePrivacyDots
                    text={charts.heroPlanOf(spendText, money(plan.planned))}
                  />
                ) : (
                  <>
                    <FormattedAmount text={spendText} />{" "}
                    <span className="bridge-hh-hero__plan-of">
                      {charts.heroPlanOf("", money(plan.planned)).trim()}
                    </span>
                  </>
                )}
              </p>
              {amountsHidden ? null : plan.over > 0 ? (
                <span className="bridge-hh-hero__chip bridge-hh-hero__chip--over">
                  {charts.categoriesOverBy(money(plan.over))}
                </span>
              ) : plan.room > 0 ? (
                <span className="bridge-hh-hero__chip bridge-hh-hero__chip--room">
                  {charts.cashflowPlanRoom(money(plan.room))}
                </span>
              ) : null}
              {/* Names the shades; hover lights the category in its real tint. */}
              {amountsHidden || keyParts.length < 2 ? null : (
                <ul className="bridge-hh-hero__key">
                  {keyParts.map((part) => {
                    const isActive = activePart?.key === part.key;
                    const isDimmed = activePart != null && !isActive;
                    const hoverTint = resolveHouseholdTachoCategoryTint(
                      part.key,
                    );
                    const partSummary = summarizeHouseholdTachoSegment({
                      partLength: part.length,
                      totalLength: totalArcLength,
                      spend,
                      exactAmount: part.amount,
                    });
                    const label = partLabel(part.key);
                    const spoken = `${label}: ${money(partSummary.amount)}, ${formatPercentPoints(partSummary.sharePct, formatLocale, 0)}`;
                    return (
                      <li
                        key={part.key}
                        data-active={isActive ? "1" : undefined}
                        data-dimmed={isDimmed ? "1" : undefined}
                      >
                        <button
                          type="button"
                          className="bridge-hh-hero__key-btn captain-focus-ring"
                          aria-label={spoken}
                          aria-pressed={isActive}
                          onClick={() =>
                            writeBridgeHouseholdCategoryHighlight(
                              isActive ? null : part.key,
                            )
                          }
                          onPointerEnter={() =>
                            writeBridgeHouseholdCategoryHighlight(part.key)
                          }
                          onPointerLeave={() => clearIfActive(part.key)}
                          onFocus={() =>
                            writeBridgeHouseholdCategoryHighlight(part.key)
                          }
                          onBlur={() => clearIfActive(part.key)}
                        >
                          <span
                            className="bridge-plan-gauge__swatch"
                            data-tone={part.tone}
                            style={
                              isActive
                                ? ({
                                    backgroundColor: hoverTint,
                                  } as CSSProperties)
                                : undefined
                            }
                          />
                          <span>{label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </>
      ) : null}

      {plan == null && planHref ? (
        <>
          <span className="bridge-hh-hero__sep" aria-hidden="true" />
          <div
            className="bridge-hh-hero__plan-empty"
            data-bridge-plan-state="none"
          >
            <p className="bridge-hh-hero__label">{charts.heroNoPlanLabel}</p>
            <p className="bridge-hh-hero__plan-empty-text">
              {charts.heroNoPlanText}
            </p>
            <Link
              href={planHref}
              className="bridge-recent-activity-link bridge-recent-activity-link--all captain-focus-ring"
            >
              {charts.heroNoPlanCta} ›
            </Link>
          </div>
        </>
      ) : null}

      {footer ? <div className="bridge-hh-hero__footer">{footer}</div> : null}
    </section>
  );
}
