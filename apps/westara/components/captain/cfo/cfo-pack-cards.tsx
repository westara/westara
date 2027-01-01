"use client";

import Link from "next/link";

import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { ActualsKpiJumpArrow } from "@/components/captain/budget/budget-actuals-flow-kpi";
import { ExplainNumberLink } from "@/components/captain/explain-number-link";
import { KpiCard } from "@/components/captain/kpi-card";
import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { CfoPackOutput } from "@/lib/captain/ai/cfo-pack-shared";
import {
  formatSavingsRateGlanceText,
  formatSpendMultipleFigure,
  resolveSavingsRateGlance,
} from "@/lib/captain/bridge/bridge-cashflow-glance-truth-shared";
import { categoryTileTintCss } from "@/lib/captain/budget/budget-category-tiles-shared";
import { BUDGET_KPI_CARD_CLASS } from "@/lib/captain/budget/budget-ui-shared";
import {
  formatEur,
  formatPctPoints,
  formatPercentPoints,
} from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

/** d90 window — matches the savings figure shown on the tile. */
const SAVINGS_RATE_EXPLAIN_WINDOW_DAYS = 90;

export type CfoPackCardsCopy = {
  runway: string;
  runwayHint: string;
  /** Folded into the runway value (`0,6 Monate`) so the tile is two lines. */
  runwayUnit?: string;
  runwayEmpty: string;
  savings: string;
  /** Quiet line under Sparquote when own-account savings are above zero. */
  savingsOwn?: (amount: string) => string;
  savingsWindow30: (value: string) => string;
  savingsWindow365: (value: string) => string;
  /** Extreme low-income window: `Ausgaben ≈ {multiple}× Einnahmen`. */
  spendMultiple?: (multiple: string) => string;
  gravity: string;
  incomeGravity?: string;
  need90Days: string;
  categorizeFirst: string;
  categoryLabel?: (category: string) => string;
  /** Slim mix bar: remainder after top 3. */
  topSpendRest?: string;
  /** Accessible name for the top-spend mix bar. */
  topSpendStackAria?: string;
};

type CfoPackCardsProps = {
  pack: CfoPackOutput;
  copy: CfoPackCardsCopy;
  variant: "bridge" | "actuals";
  /** Actuals Top income mix (separate from spend `pack`). */
  incomePack?: CfoPackOutput | null;
  onJumpSpend?: () => void;
  onJumpIncome?: () => void;
  spendPressed?: boolean;
  incomePressed?: boolean;
  spendJumpAria?: string;
  incomeJumpAria?: string;
  /** Übersicht eye. Actuals leaves this off. */
  maskAmounts?: boolean;
};

type CfoPackTopSpendCardProps = {
  copy: CfoPackCardsCopy;
  category: string;
  year: number;
  month: number;
  /** Display-only amount. Omit so the tile matches Actuals (`% Category`). */
  amountLabel?: string;
  pack?: CfoPackOutput | null;
  /** Actuals: jump to bookings filtered to this category. */
  onJump?: () => void;
  /**
   * Übersicht: open Income & expenses for this category.
   * Mutually exclusive with `onJump`.
   */
  href?: string;
  /** Runner-up categories. Each opens its own bookings. */
  companionHref?: (category: string) => string;
  pressed?: boolean;
  actionAriaLabel?: string;
  /** Override the strip label (Top income vs Top spend). */
  label?: string;
  /** Quiet period the mix covers, such as "bis 25.10." or "Mai–Okt". */
  periodLabel?: string;
  /** Übersicht eye. Actuals leaves this off. */
  maskAmounts?: boolean;
};

/** Intl percent: de `27,6 %` (U+00A0), en-US `27.6%`. */
function pctLabel(value: number, formatLocale: string): string {
  return formatPercentPoints(value, formatLocale);
}

function runwayFigure(months: number, formatLocale: string): string {
  return formatPctPoints(
    months,
    formatLocale,
    Number.isInteger(months) ? 0 : 1,
  );
}

/** Number stays the fact; the unit sits beside it, quieter, as in the mock. */
export function RunwayGlance({
  figure,
  unit,
  announced,
}: {
  figure: string;
  unit: string;
  announced: string;
}) {
  const glued = unit === "%" || unit === "€";
  return (
    <span
      className={
        glued
          ? "bridge-runway-value bridge-runway-value--glued"
          : "bridge-runway-value"
      }
    >
      <span className="sr-only">{announced}</span>
      <FormattedAmount text={figure} announce={false} zero="figure" />
      {/* DIN 5008: U+00A0 before % and € (de `45 %`, `12 €`). */}
      {glued ? <span className="captain-amount-gap">{"\u00a0"}</span> : null}
      <span className="bridge-runway-value__unit">{unit}</span>
    </span>
  );
}

/** Runway figure + unit for screen readers (`0,6 Monate`). */
export function runwayMonthsValueLine(
  months: number,
  unit: string,
  formatLocale: string,
): string {
  return `${formatPctPoints(months, formatLocale, Number.isInteger(months) ? 0 : 1)} ${unit}`;
}

/**
 * Phone morning glance: one companion window (30d, else 365d).
 * Desktop: both, mid-dot.
 */
export function savingsRateCompanionHints(windows: {
  d30: string | null;
  d365: string | null;
}): { phone: string | null; desktop: string | null } {
  const phone = windows.d30 ?? windows.d365;
  const desktopParts = [windows.d30, windows.d365].filter(
    (part): part is string => part != null,
  );
  return {
    phone,
    desktop: desktopParts.length > 0 ? desktopParts.join(" · ") : null,
  };
}

const GRAVITY_HINT_MAX = 3;

function categoryName(
  category: string,
  categoryLabel?: (category: string) => string,
): string {
  return categoryLabel?.(category) ?? category;
}

/** Headline: share first, then category — e.g. `67,8 % Rent`. */
export function topSpendValueLine(
  category: string,
  weightPct: number,
  formatLocale: string,
  categoryLabel?: (category: string) => string,
): string {
  return `${pctLabel(weightPct, formatLocale)} ${categoryName(category, categoryLabel)}`;
}

/** Companion categories only — the leader’s % lives on the value line. */
export function gravityCompanionHintLine(
  gravity: CfoPackOutput["categoryGravity"],
  formatLocale: string,
  categoryLabel?: (category: string) => string,
): string | undefined {
  const companions = gravity.slice(1, GRAVITY_HINT_MAX);
  if (companions.length === 0) return undefined;
  return companions
    .map(
      (row) =>
        `${categoryName(row.category, categoryLabel)} ${pctLabel(row.weightPct, formatLocale)}`,
    )
    .join(" · ");
}

function monthFromAsOf(asOf: string): { year: number; month: number } {
  return {
    year: Number(asOf.slice(0, 4)),
    month: Number(asOf.slice(5, 7)),
  };
}

/** Runner-up mix. Each name opens that category's bookings. */
export function GravityCompanionLinks({
  gravity,
  formatLocale,
  categoryLabel,
  hrefFor,
}: {
  gravity: CfoPackOutput["categoryGravity"];
  formatLocale: string;
  categoryLabel?: (category: string) => string;
  hrefFor: (category: string) => string;
}) {
  const companions = gravity.slice(1, GRAVITY_HINT_MAX);
  if (companions.length === 0) return null;
  return (
    <span className="bridge-cashflow-companion-links">
      {companions.map((row, index) => {
        const name = categoryName(row.category, categoryLabel);
        const share = pctLabel(row.weightPct, formatLocale);
        return (
          <span key={row.category} className="bridge-cashflow-companion-item">
            {index > 0 ? (
              <span className="bridge-cashflow-companion-sep" aria-hidden>
                ·
              </span>
            ) : null}
            <Link
              href={hrefFor(row.category)}
              className="bridge-cashflow-companion-link captain-focus-ring"
            >
              {name}{" "}
              <span className="bridge-cashflow-companion-share">
                <FormattedNumericText text={share} announce={false} />
              </span>
            </Link>
          </span>
        );
      })}
    </span>
  );
}

/** Top-spend inner tile — category + optional amount. */
export function CfoPackTopSpendCard({
  copy,
  category,
  amountLabel,
  pack = null,
  onJump,
  href,
  companionHref,
  pressed = false,
  actionAriaLabel,
  label,
  periodLabel,
  maskAmounts = false,
}: CfoPackTopSpendCardProps) {
  const formatLocale = useFormatLocale();
  const gravity =
    pack?.categoryGravity.find((row) => row.category === category) ?? null;
  const name = categoryName(category, copy.categoryLabel);
  const gravityHint = pack
    ? gravityCompanionHintLine(
        pack.categoryGravity,
        formatLocale,
        copy.categoryLabel,
      )
    : undefined;
  /** Amount is decision money; otherwise share then category. */
  const headline = gravity
    ? topSpendValueLine(
        gravity.category,
        gravity.weightPct,
        formatLocale,
        copy.categoryLabel,
      )
    : name;
  const hiddenFigure = amountLabel ?? (gravity ? headline : null);
  const value =
    maskAmounts && hiddenFigure != null ? (
      <BridgePrivacyDots text={hiddenFigure} />
    ) : (
      (amountLabel ??
      (gravity ? <FormattedNumericText text={headline} /> : headline))
    );
  const companionLinks =
    href && companionHref && pack && !maskAmounts ? (
      <GravityCompanionLinks
        gravity={pack.categoryGravity}
        formatLocale={formatLocale}
        categoryLabel={copy.categoryLabel}
        hrefFor={companionHref}
      />
    ) : null;
  const caption =
    companionLinks ??
    (maskAmounts && gravity ? name : amountLabel ? name : gravityHint);
  const topRows = pack?.categoryGravity.slice(0, 3) ?? [];
  const topShare = topRows.reduce((sum, row) => sum + row.weightPct, 0);
  const restShare = Math.max(0, 100 - topShare);
  const stackSegments =
    topRows.length > 0
      ? [
          ...topRows.map((row) => ({
            key: row.category,
            share: row.weightPct,
            color: categoryTileTintCss(row.category),
            label: categoryName(row.category, copy.categoryLabel),
          })),
          ...(restShare > 0.5
            ? [
                {
                  key: "rest",
                  share: restShare,
                  color: "var(--muted)",
                  label: copy.topSpendRest ?? "Rest",
                },
              ]
            : []),
        ]
      : [];
  const stack =
    stackSegments.length > 0 ? (
      <div
        className="bridge-cashflow-top-spend__stack"
        role="img"
        aria-label={copy.topSpendStackAria ?? copy.gravity}
      >
        {stackSegments.map((seg) => (
          <span
            key={seg.key}
            className="bridge-cashflow-top-spend__stack-seg"
            style={{
              flexGrow: seg.share,
              flexBasis: 0,
              background: seg.color,
            }}
            title={seg.label}
          />
        ))}
      </div>
    ) : null;
  const hint =
    stack || caption ? (
      <>
        {stack}
        {caption}
      </>
    ) : undefined;
  const explainGravity =
    gravity != null ? (
      <ExplainNumberLink
        variant="icon"
        context={{
          topic: "category-gravity",
          category: gravity.category,
          categoryLabel: categoryName(gravity.category, copy.categoryLabel),
          weightPct: gravity.weightPct,
          variance: gravity.variance,
        }}
      />
    ) : null;
  const jumpArrow = onJump && !href ? <ActualsKpiJumpArrow /> : null;
  const labelAction =
    explainGravity || jumpArrow ? (
      <span className="inline-flex items-center gap-0.5">
        {explainGravity}
        {jumpArrow}
      </span>
    ) : undefined;

  return (
    <KpiCard
      label={label ?? copy.gravity}
      value={value}
      hint={hint}
      density="bridge"
      className={cn(
        BUDGET_KPI_CARD_CLASS,
        "bridge-cashflow-top-spend",
        onJump && pressed && "fleet-kpi--jump-on",
      )}
      href={href}
      hintOutsideLink={companionLinks != null || stack != null}
      onClick={href ? undefined : onJump}
      pressed={onJump && !href ? pressed : undefined}
      actionAriaLabel={actionAriaLabel}
      labelAction={labelAction}
      labelExtra={
        periodLabel ? (
          <span className="captain-type-meta font-normal normal-case tracking-normal text-muted-foreground">
            {periodLabel}
          </span>
        ) : undefined
      }
    />
  );
}

/** A runway from a few days of spending is a guess, so it waits a month. */
const RUNWAY_GLANCE_MIN_DAYS = 30;

/**
 * The 90-day savings and the runway as plain text, for one quiet line (the
 * Haushalt dashboard's Sparquote card, 2026-12-21). Same rules as the
 * cards: a rate, or the spend multiple when income is thin; null when the
 * pack has too little to say.
 */
export function cfoPackGlanceTexts(
  pack: CfoPackOutput,
  copy: Pick<CfoPackCardsCopy, "runwayUnit" | "spendMultiple">,
  formatLocale: string,
): { savingsText: string | null; runwayText: string | null } {
  const glance = resolveSavingsRateGlance({
    rate: pack.savingsRate.d90,
    income90: pack.income90,
    consumption90: pack.consumption90,
  });
  const multiple =
    glance.kind === "spend_multiple"
      ? formatSpendMultipleFigure(glance.multiple, formatLocale)
      : null;
  const savingsText =
    glance.kind === "rate"
      ? formatSavingsRateGlanceText(glance, formatLocale)
      : multiple != null && copy.spendMultiple
        ? copy.spendMultiple(multiple)
        : multiple != null
          ? `≈ ${multiple}×`
          : null;
  const runwayText =
    pack.runwayMonths != null &&
    (pack.spendingDays ?? RUNWAY_GLANCE_MIN_DAYS) >= RUNWAY_GLANCE_MIN_DAYS
      ? copy.runwayUnit
        ? runwayMonthsValueLine(
            pack.runwayMonths,
            copy.runwayUnit,
            formatLocale,
          )
        : formatPctPoints(pack.runwayMonths, formatLocale)
      : null;
  return { savingsText, runwayText };
}

export function CfoPackCards({
  pack,
  copy,
  variant,
  incomePack = null,
  onJumpSpend,
  onJumpIncome,
  spendPressed = false,
  incomePressed = false,
  spendJumpAria,
  incomeJumpAria,
  maskAmounts = false,
}: CfoPackCardsProps) {
  const formatLocale = useFormatLocale();
  const period = monthFromAsOf(pack.asOf);
  const kpiEmptyLine =
    pack.emptyReason === "categorize" ? copy.categorizeFirst : copy.need90Days;
  const topGravity = pack.categoryGravity[0] ?? null;
  const d90 = pack.savingsRate.d90;
  const ownSaved = pack.savingsParts?.d90.ownAccountAmount ?? 0;
  const savingsOwnText =
    ownSaved > 0 && copy.savingsOwn
      ? copy.savingsOwn(formatEur(ownSaved, false, formatLocale))
      : null;

  if (variant === "actuals") {
    const topIncome = incomePack?.categoryGravity[0] ?? null;
    if (!topGravity && !topIncome) return null;
    return (
      <>
        {topIncome && incomePack ? (
          <CfoPackTopSpendCard
            pack={incomePack}
            copy={copy}
            label={copy.incomeGravity ?? copy.gravity}
            category={topIncome.category}
            year={period.year}
            month={period.month}
            onJump={onJumpIncome}
            pressed={incomePressed}
            actionAriaLabel={incomeJumpAria}
          />
        ) : null}
        {topGravity ? (
          <CfoPackTopSpendCard
            pack={pack}
            copy={copy}
            category={topGravity.category}
            year={period.year}
            month={period.month}
            onJump={onJumpSpend}
            pressed={spendPressed}
            actionAriaLabel={spendJumpAria}
          />
        ) : null}
      </>
    );
  }

  const savingsGlance = resolveSavingsRateGlance({
    rate: d90,
    income90: pack.income90,
    consumption90: pack.consumption90,
  });
  const savingsRateFigure =
    savingsGlance.kind === "rate"
      ? formatPctPoints(
          savingsGlance.rate,
          formatLocale,
          savingsGlance.fractionDigits,
        )
      : null;
  const spendMultipleFigure =
    savingsGlance.kind === "spend_multiple"
      ? formatSpendMultipleFigure(savingsGlance.multiple, formatLocale)
      : null;
  const savingsText =
    savingsGlance.kind === "rate"
      ? formatSavingsRateGlanceText(savingsGlance, formatLocale)
      : spendMultipleFigure != null && copy.spendMultiple
        ? copy.spendMultiple(spendMultipleFigure)
        : spendMultipleFigure != null
          ? `≈ ${spendMultipleFigure}×`
          : null;
  const runwayText =
    pack.runwayMonths != null
      ? copy.runwayUnit
        ? runwayMonthsValueLine(
            pack.runwayMonths,
            copy.runwayUnit,
            formatLocale,
          )
        : formatPctPoints(pack.runwayMonths, formatLocale)
      : null;
  const runwayGlanceFigure =
    pack.runwayMonths != null
      ? runwayFigure(pack.runwayMonths, formatLocale)
      : null;
  const runwayUnitLabel =
    pack.runwayMonths != null
      ? copy.runwayHint.trim() || copy.runwayUnit
      : null;

  return (
    <>
      <KpiCard
        label={copy.runway}
        value={
          maskAmounts && runwayText != null ? (
            <BridgePrivacyDots text={runwayText} />
          ) : runwayGlanceFigure != null &&
            runwayUnitLabel &&
            copy.runwayUnit ? (
            <RunwayGlance
              figure={runwayGlanceFigure}
              unit={runwayUnitLabel}
              announced={`${runwayGlanceFigure} ${runwayUnitLabel}`}
            />
          ) : (
            (runwayText ?? "—")
          )
        }
        hint={
          pack.runwayMonths != null
            ? copy.runwayUnit
              ? undefined
              : copy.runwayHint
            : kpiEmptyLine
        }
        density="bridge"
        className={BUDGET_KPI_CARD_CLASS}
        labelAction={
          <ExplainNumberLink
            variant="icon"
            context={{
              topic: "cash-runway",
              runwayMonths: pack.runwayMonths,
              cashOnHand: pack.cashOnHand,
              burn: pack.burn,
            }}
          />
        }
      />
      <KpiCard
        label={copy.savings}
        value={
          maskAmounts && savingsText != null ? (
            <BridgePrivacyDots text={savingsText} dots="•••" />
          ) : savingsRateFigure != null ? (
            <RunwayGlance
              figure={savingsRateFigure}
              unit="%"
              // savingsText is the Intl rate whenever savingsRateFigure is set.
              announced={savingsText ?? ""}
            />
          ) : savingsText != null ? (
            <span className="bridge-cashflow-fact-sentence">{savingsText}</span>
          ) : (
            "—"
          )
        }
        hint={
          savingsOwnText ? (
            maskAmounts ? (
              <BridgePrivacyDots text={savingsOwnText} dots="•••" />
            ) : (
              <span
                className="captain-type-meta"
                data-testid="savings-own-line"
              >
                {savingsOwnText}
              </span>
            )
          ) : d90 != null ? undefined : (
            kpiEmptyLine
          )
        }
        density="bridge"
        className={BUDGET_KPI_CARD_CLASS}
        labelAction={
          d90 != null ? (
            <ExplainNumberLink
              variant="icon"
              context={{
                topic: "savings-rate",
                rate: d90,
                income: pack.income90,
                consumption: pack.consumption90,
                windowDays: SAVINGS_RATE_EXPLAIN_WINDOW_DAYS,
              }}
            />
          ) : undefined
        }
      />
    </>
  );
}
