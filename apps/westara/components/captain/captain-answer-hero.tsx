"use client";

import { ChevronDown } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useId } from "react";

import { cn } from "@/lib/utils";

export type CaptainAnswerHeroMeter = {
  label: string;
  percentLabel: string;
  /** Within-plan share of the track, 0–100. */
  planPct: number;
  /** Over-plan share. 0 keeps the single quiet fill. */
  overPct: number;
  ariaLabel: string;
  leading: ReactNode;
  trailing: ReactNode | null;
  /** "Today" tick on the track, 0–100, for a period still running. */
  todayPct?: number | null;
  /** Hover text for the today tick. */
  todayTitle?: string;
};

export type CaptainAnswerHeroLegendRow = {
  id: string;
  label: string;
  amount: ReactNode;
  shareLabel: string;
  /**
   * 0–100 bar length when `barPct` is omitted.
   * Share-of-spend lists still use this. Plan lists pass `barPct`.
   */
  sharePct: number;
  /** CSS color for the swatch and the share bar. Ignored when `rest` is set. */
  swatch: string;
  /** Replaces the color dot. Omitted with `inlineShare`, which has no mark. */
  mark?: ReactNode;
  /**
   * Bar length 0–100. Null omits the bar.
   * On a plan list this is actual against the plan, not the share of spend.
   */
  barPct?: number | null;
  /** `plan` is one ink. `swatch` is flat. `blend` eases the category color into the track. */
  barInk?: "plan" | "swatch" | "blend";
  /** Share sits in its own column. The category mark is omitted. */
  inlineShare?: boolean;
  /** Booking count beside the amount. Omitted hides the column. */
  countLabel?: ReactNode;
  /**
   * Small plan line on the track, 0–100. The track stays the plan;
   * this marks where the plan ends.
   */
  planMarkPct?: number | null;
  /** Solid share of an over-plan fill. */
  planPct?: number;
  /** Hatched share of an over-plan fill. Above 0 switches the fill to the hatch. */
  overPct?: number;
  overPlan?: boolean;
  /** Plain explanation of the bar and the hatch. */
  title?: string;
  rest?: boolean;
  onSelect?: () => void;
  pressed?: boolean;
  selectAria?: string;
};

export type CaptainAnswerHeroSleeve = {
  expanded: boolean;
  onToggle: () => void;
  panelId: string;
  /** Assistive name for the chevron, such as “Beitrag ansehen”. */
  openLabel: string;
  panel: ReactNode;
  testId?: string;
};

type CaptainAnswerHeroProps = {
  label: string;
  value: ReactNode;
  tone?: "neutral" | "negative" | "zero";
  meta: ReactNode;
  /**
   * `whisper` is the quiet caption. `read` sits with the figure
   * (must-read size, closer color). Fleet stays on whisper.
   */
  metaTone?: "whisper" | "read";
  /** Quiet line beside the answer on desktop, under it on a phone. */
  aside?: ReactNode;
  /** The answer becomes a chevron sleeve and the panel unfolds in the card. */
  sleeve?: CaptainAnswerHeroSleeve | null;
  meter?: CaptainAnswerHeroMeter | null;
  legendTitle?: string;
  legend?: readonly CaptainAnswerHeroLegendRow[];
  /**
   * Fold the legend from its title. Omitted keeps the list open with no
   * control, which is what Finanzwerte uses.
   */
  legendExpanded?: boolean;
  onLegendToggle?: () => void;
  /** Full-width band at the bottom of the answer card. */
  footer?: ReactNode;
  /** A phone shows the figure and the bar without the line above the bar. */
  calmOnPhone?: boolean;
  testId?: string;
};

function AnswerCopy({
  as: Tag,
  labelId,
  label,
  value,
  tone,
  meta,
  metaTone,
}: {
  as: "p" | "span";
  labelId: string;
  label: string;
  value: ReactNode;
  tone: "neutral" | "negative" | "zero";
  meta: ReactNode;
  metaTone: "whisper" | "read";
}) {
  const block = Tag === "span" ? "block" : undefined;
  return (
    <>
      <Tag
        id={labelId}
        className={cn("captain-type-label text-muted-foreground", block)}
      >
        {label}
      </Tag>
      <Tag
        className={cn(
          "captain-answer-hero__value font-mono font-semibold tabular-nums tracking-tight",
          block,
          tone === "negative" && "captain-answer-hero__value--negative",
          tone === "zero" && "captain-answer-hero__value--zero",
        )}
      >
        {value}
      </Tag>
      <Tag
        className={cn(
          "captain-answer-hero__meta",
          metaTone === "read"
            ? "captain-answer-hero__meta--read"
            : "captain-type-meta",
          block,
        )}
      >
        {meta}
      </Tag>
    </>
  );
}

/**
 * One answer, the line under it, and an optional meter or legend.
 * Finanzwerte and Budget can reuse this shell. The number color is the
 * caller's tone — this shell does not paint wealth gold.
 */
export function CaptainAnswerHero({
  label,
  value,
  tone = "neutral",
  meta,
  metaTone = "whisper",
  aside = null,
  sleeve = null,
  meter = null,
  legendTitle,
  legend = [],
  legendExpanded = true,
  onLegendToggle,
  footer = null,
  calmOnPhone = false,
  testId,
}: CaptainAnswerHeroProps) {
  const labelId = useId();
  const legendId = useId();
  const legendListId = useId();
  const showLegend = legendTitle != null && legend.length > 0;
  const legendOpen = onLegendToggle == null || legendExpanded;

  return (
    <div
      className={cn(
        "captain-answer-hero",
        calmOnPhone && "captain-answer-hero--calm",
      )}
      data-testid={testId}
    >
      <section className="captain-answer-hero__card" aria-labelledby={labelId}>
        <div
          className={cn(
            "captain-answer-hero__main",
            meter && "captain-answer-hero__main--split",
            aside && "captain-answer-hero__main--aside",
          )}
        >
          <div className="captain-answer-hero__answer min-w-0">
            {sleeve ? (
              <button
                type="button"
                className="captain-answer-hero__sleeve"
                aria-expanded={sleeve.expanded}
                aria-controls={sleeve.expanded ? sleeve.panelId : undefined}
                data-testid={sleeve.testId}
                onClick={sleeve.onToggle}
              >
                <AnswerCopy
                  as="span"
                  labelId={labelId}
                  label={label}
                  value={value}
                  tone={tone}
                  meta={meta}
                  metaTone={metaTone}
                />
                <ChevronDown
                  className="captain-answer-hero__sleeve-chevron"
                  aria-hidden
                />
                <span className="sr-only">{sleeve.openLabel}</span>
              </button>
            ) : (
              <AnswerCopy
                as="p"
                labelId={labelId}
                label={label}
                value={value}
                tone={tone}
                meta={meta}
                metaTone={metaTone}
              />
            )}
          </div>
          {aside ? (
            <div className="captain-answer-hero__aside captain-type-meta">
              {aside}
            </div>
          ) : null}
          {meter ? (
            <div className="captain-answer-hero__meter">
              <div className="captain-answer-hero__meter-row captain-answer-hero__meter-head">
                <span>{meter.label}</span>
                <span className="captain-answer-hero__meter-pct">
                  {meter.percentLabel}
                </span>
              </div>
              <div className="captain-answer-hero__meter-rail">
                <div
                  className={cn(
                    "captain-answer-hero__meter-track",
                    meter.overPct > 0 &&
                      "captain-answer-hero__meter-track--over",
                  )}
                  role="img"
                  aria-label={meter.ariaLabel}
                >
                  <span
                    className="captain-answer-hero__meter-fill"
                    style={
                      meter.overPct > 0
                        ? { flexGrow: meter.planPct }
                        : { width: `${meter.planPct}%` }
                    }
                  />
                  {meter.overPct > 0 ? (
                    <span
                      className="captain-answer-hero__meter-over"
                      style={{ flexGrow: meter.overPct }}
                    />
                  ) : null}
                </div>
                {meter.todayPct != null ? (
                  <span
                    className="captain-answer-hero__today-mark"
                    style={{ left: `${meter.todayPct}%` }}
                    title={meter.todayTitle}
                    aria-hidden
                  />
                ) : null}
              </div>
              <div className="captain-answer-hero__meter-row">
                <span className="captain-answer-hero__meter-leading">
                  {meter.leading}
                </span>
                {meter.trailing ? (
                  <span className="captain-answer-hero__meter-whisper captain-type-meta">
                    {meter.trailing}
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
        {sleeve?.expanded ? (
          <div id={sleeve.panelId}>{sleeve.panel}</div>
        ) : null}
        {footer ? (
          <div className="captain-answer-hero__footer">{footer}</div>
        ) : null}
      </section>
      {showLegend ? (
        <section
          className={cn(
            "captain-answer-hero__card",
            !legendOpen && "captain-answer-hero__card--folded",
          )}
          aria-labelledby={legendId}
        >
          {onLegendToggle ? (
            <h2 id={legendId} className="captain-answer-hero__legend-heading">
              <button
                type="button"
                className="captain-answer-hero__legend-toggle captain-focus-ring"
                aria-expanded={legendOpen}
                aria-controls={legendOpen ? legendListId : undefined}
                onClick={onLegendToggle}
              >
                <span className="bridge-section-label">{legendTitle}</span>
                <ChevronDown
                  aria-hidden
                  className={cn(
                    "captain-answer-hero__fold-chevron",
                    !legendOpen && "captain-answer-hero__fold-chevron--closed",
                  )}
                />
              </button>
            </h2>
          ) : (
            <h2 id={legendId} className="bridge-section-label">
              {legendTitle}
            </h2>
          )}
          {legendOpen ? (
            <ul
              id={onLegendToggle ? legendListId : undefined}
              className="captain-answer-hero__legend"
            >
              {legend.map((row) => {
                const inline = row.inlineShare === true;
                const barPct =
                  row.barPct === undefined ? row.sharePct : row.barPct;
                const planInk = row.barInk === "plan";
                const blend = row.barInk === "blend" && !row.rest;
                const showCount = row.countLabel != null;
                const barTint: CSSProperties | undefined = blend
                  ? ({ "--bar": row.swatch } as CSSProperties)
                  : undefined;
                const swatchClass = cn(
                  "captain-answer-hero__swatch",
                  row.rest && "captain-answer-hero__swatch--rest",
                );
                const swatchStyle = row.rest
                  ? undefined
                  : { background: row.swatch };
                const body = (
                  <>
                    {inline ? null : (
                      <span className="captain-answer-hero__mark" aria-hidden>
                        {row.mark ?? (
                          <span className={swatchClass} style={swatchStyle} />
                        )}
                      </span>
                    )}
                    <span
                      className={cn(
                        "captain-answer-hero__name",
                        row.rest && "text-muted-foreground",
                      )}
                    >
                      {row.label}
                    </span>
                    <span className="captain-answer-hero__amount">
                      {row.amount}
                    </span>
                    {showCount ? (
                      <span className="captain-answer-hero__count">
                        {row.countLabel}
                      </span>
                    ) : null}
                    <span className="captain-answer-hero__share">
                      {row.shareLabel}
                    </span>
                    {barPct == null ? null : (
                      <span
                        className={cn(
                          "captain-answer-hero__bar",
                          blend && "captain-answer-hero__bar--tint",
                        )}
                        style={barTint}
                        aria-hidden
                      >
                        <span
                          className={cn(
                            "captain-answer-hero__bar-fill",
                            planInk && "captain-answer-hero__bar-fill--ink",
                            blend && "captain-answer-hero__bar-fill--blend",
                            row.rest && "captain-answer-hero__bar-fill--rest",
                            row.overPlan &&
                              "captain-answer-hero__bar-fill--over",
                          )}
                          style={{
                            width: `${Math.min(100, Math.max(0, barPct))}%`,
                            minWidth: barPct > 0 ? "0.375rem" : 0,
                            ...(row.rest || row.overPlan || planInk || blend
                              ? {}
                              : { backgroundColor: row.swatch }),
                          }}
                        >
                          {row.overPlan ? (
                            <>
                              <span
                                className="captain-answer-hero__bar-plan"
                                style={{ flexGrow: row.planPct ?? 0 }}
                              />
                              <span
                                className="captain-answer-hero__bar-over"
                                style={{ flexGrow: row.overPct ?? 0 }}
                              />
                            </>
                          ) : null}
                        </span>
                        {row.planMarkPct != null ? (
                          <span
                            className="captain-answer-hero__plan-mark"
                            style={{ left: `${row.planMarkPct}%` }}
                          />
                        ) : null}
                      </span>
                    )}
                  </>
                );
                return (
                  <li key={row.id}>
                    {row.onSelect ? (
                      <button
                        type="button"
                        className={cn(
                          "captain-answer-hero__row captain-focus-ring",
                          inline && "captain-answer-hero__row--plain",
                          showCount && "captain-answer-hero__row--counts",
                        )}
                        aria-pressed={row.pressed ?? false}
                        aria-label={row.selectAria}
                        onClick={row.onSelect}
                      >
                        {body}
                      </button>
                    ) : (
                      <div
                        className={cn(
                          "captain-answer-hero__row",
                          inline && "captain-answer-hero__row--plain",
                          showCount && "captain-answer-hero__row--counts",
                        )}
                      >
                        {body}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
