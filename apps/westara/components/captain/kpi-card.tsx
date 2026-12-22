import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useId } from "react";

import { CaptainHelpInfotip } from "@/components/captain/captain-help-infotip";
import {
  FormattedAmount,
  type FormattedAmountSurface,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { formatMessage } from "@/lib/i18n/message-format";
import { cn } from "@/lib/utils";

export type KpiCardDensity = "default" | "bridge";

export type KpiCardProps = {
  label: string;
  value: ReactNode;
  suffix?: string;
  hint?: ReactNode;
  /** Whisper as-of, sits on the meter (not in the bottom meta stack). */
  asOf?: string;
  /** Quiet secondary line under the hint (e.g. day-change drivers). */
  footer?: ReactNode;
  /**
   * Methodology only (how the number is built) — never a glossary for the label.
   * Prefer an always-visible `hint` caption; ⓘ is a last resort when the
   * construction is non-obvious and too long for a caption.
   */
  labelHelp?: string;
  /** Name for the ⓘ trigger; defaults to `common.aboutLabel` ("About {label}"). */
  labelHelpAriaLabel?: string;
  /** Optional action beside the label (e.g. explain-with-Grok icon). */
  labelAction?: ReactNode;
  /** In-flow trailing chrome on the title row (same baseline as the label). */
  labelExtra?: ReactNode;
  accent?: boolean;
  valueClassName?: string;
  meter?: number;
  meterVariant?: "momentum" | "btc";
  /**
   * Open-month pace tick (0–100) on the meter track. When set, the track is
   * a custom bar (native `<meter>` cannot place a marker).
   */
  meterPace?: number;
  /** Warning fill when spend is ahead of calendar pace. */
  meterTone?: "neutral" | "warning";
  /** Whisper series in the meter track (no nested card). */
  spark?: ReactNode;
  /**
   * `bridge` — md+ dense strip (fluid mono, one-line label, caption band)
   * so long DE EUR fits half/third cards. Phone (≤767px) uses default
   * density: same pad as default, no compact value band. The class stays
   * on the node so household CSS hooks still match. As-of stays hidden on
   * phone (chrome, not the figure) — owner exception, Clear control P0.
   */
  density?: KpiCardDensity;
  className?: string;
  /**
   * Display € (same size as the digits) vs the quieter row mark.
   * Defaults to hero when `accent` is set. Pass `hero` without `accent`
   * when the figure should match its peers but stay foreground.
   */
  amountSurface?: FormattedAmountSurface;
  /**
   * Whole-tile route. Mutually exclusive with `onClick` — `href` wins.
   * Wealth Übersicht tiles stay glance-only. Household cashflow facts use this.
   */
  href?: string;
  /**
   * Keep the caption outside the tile link so it can hold its own links
   * (Top-Ausgabe companions). A stretched hit area still covers the caption;
   * those inner links sit above it.
   */
  hintOutsideLink?: boolean;
  /** Whole-tile action (Actuals Rein/Raus jump). */
  onClick?: () => void;
  pressed?: boolean;
  /** Jump purpose only — announced as description so the amount stays the name. */
  actionAriaLabel?: string;
};

export function KpiCard({
  label,
  value,
  suffix,
  hint,
  asOf,
  footer,
  labelHelp,
  labelHelpAriaLabel,
  labelAction,
  labelExtra,
  accent,
  valueClassName,
  meter,
  meterVariant = "momentum",
  meterPace,
  meterTone = "neutral",
  spark,
  density = "default",
  amountSurface: amountSurfaceProp,
  className,
  href,
  hintOutsideLink = false,
  onClick,
  pressed = false,
  actionAriaLabel,
}: KpiCardProps) {
  const tCommon = useTranslations("common");
  const meterValue =
    meter != null ? Math.min(100, Math.max(0, meter)) : undefined;
  const paceValue =
    meterPace != null ? Math.min(100, Math.max(0, meterPace)) : undefined;
  const isBridge = density === "bridge";
  const unitSuffix = suffix?.trim() ?? "";
  const glueUnit =
    typeof value === "string" &&
    (unitSuffix === "%" || unitSuffix === "€") &&
    !value.includes(unitSuffix) &&
    !/^Ø/.test(value.trim()) &&
    value.trim() !== "—" &&
    value.trim() !== "–";
  const valueText = glueUnit ? `${value}${unitSuffix}` : value;
  const showSuffix = Boolean(suffix) && !glueUnit;
  const amountSurface = amountSurfaceProp ?? (accent ? "hero" : "default");

  const hasLabelChrome = Boolean(labelHelp || labelAction);
  const showLabel = label.trim().length > 0;
  const linked = typeof href === "string" && href.length > 0;
  const pressedButton = !linked && typeof onClick === "function";
  const interactive = linked || pressedButton;
  const captionOutside = linked && hintOutsideLink;
  const actionDescId = useId();
  const rootClassName = cn(
    "fleet-kpi relative flex h-full min-w-0 flex-col overflow-hidden rounded-xl",
    isBridge ? "fleet-kpi--bridge px-4 py-3.5" : "px-4 py-3.5",
    accent && "fleet-kpi-accent",
    interactive && "group w-full cursor-pointer captain-focus-ring",
    /* Actuals jumps are left-aligned cards. Household columns center in CSS. */
    pressedButton && "text-left",
    linked && "bridge-cashflow-jump",
    className,
  );

  const body = (
    <>
      {/*
        Explain / info chrome: pin to card top-right (not the label row) so
        44px hit targets stay inside padding and are not clipped by h-4 band.
      */}
      {hasLabelChrome ? (
        <div
          className={cn(
            "pointer-events-auto absolute z-10 flex items-center",
            /* Card-level pin — top-right corner of the shell */
            "right-1 top-1",
          )}
        >
          {labelHelp ? (
            <CaptainHelpInfotip
              ariaLabel={
                labelHelpAriaLabel ??
                formatMessage(tCommon.raw("aboutLabel"), { label })
              }
              help={labelHelp}
              side="bottom"
              align="end"
              triggerClassName="size-11 captain-touch text-muted-foreground/80 hover:bg-transparent hover:text-foreground"
              iconClassName="size-3.5"
              contentClassName="max-w-[14rem]"
            />
          ) : null}
          {labelAction}
        </div>
      ) : null}
      {/*
        Phone wraps the label (default density). md+ bridge keeps a 1-line h-4.
        Household CSS still keys off .fleet-kpi-label-band for shared baselines.
      */}
      {showLabel ? (
        <div
          className={cn(
            "relative z-[2] flex min-w-0 items-start gap-1 md:items-center",
            isBridge && "fleet-kpi-label-band shrink-0 md:h-4 md:min-h-0",
            hasLabelChrome && "pr-11 md:pr-9",
          )}
        >
          <p
            className="captain-type-label min-w-0 flex-1 text-pretty leading-snug text-muted-foreground md:truncate md:leading-4"
            title={isBridge ? undefined : label}
          >
            {label}
          </p>
          {labelExtra ? (
            <div className="ml-auto shrink-0 self-center">{labelExtra}</div>
          ) : null}
        </div>
      ) : null}
      <div
        className={cn(
          "fleet-kpi-body relative z-[2] flex min-w-0 flex-col",
          isBridge
            ? "mt-1.5 md:min-h-8 md:flex-none md:justify-start"
            : "mt-1.5",
        )}
      >
        <div
          className={cn(
            "fleet-kpi-value min-w-0 font-semibold",
            isBridge
              ? "fleet-kpi-value--bridge md:mt-1.5 md:flex md:h-8 md:min-h-0 md:w-full md:items-end md:overflow-hidden"
              : "text-xl sm:text-2xl md:overflow-hidden md:text-ellipsis md:whitespace-nowrap",
            /* 44px explain well sits on the card corner. Keep the figure clear of it. */
            hasLabelChrome && "pr-11 md:pr-8",
            accent && "text-[var(--captain-gold)]",
            valueClassName,
          )}
          translate="no"
          title={
            isBridge
              ? undefined
              : typeof valueText === "string"
                ? valueText
                : typeof value === "string"
                  ? value
                  : undefined
          }
        >
          {typeof valueText === "string" ? (
            <span className="min-w-0 flex-1 hyphens-auto whitespace-normal break-normal md:truncate md:whitespace-nowrap">
              <FormattedAmount
                text={valueText}
                surface={amountSurface}
                zero="figure"
              />
            </span>
          ) : (
            <div className="min-w-0 flex-1">{valueText}</div>
          )}
          {showSuffix ? (
            <span className="captain-amount-copy ml-1 shrink-0 text-base font-medium text-muted-foreground">
              {suffix}
            </span>
          ) : null}
          {spark ? (
            <div className="captain-kpi-spark-well ml-auto shrink-0 self-center max-md:hidden">
              {spark}
            </div>
          ) : null}
        </div>
        {meterValue != null && paceValue != null ? (
          <div
            className={cn(
              "captain-kpi-meter-track mt-2.5",
              meterTone === "warning" && "captain-kpi-meter-track--warning",
            )}
          >
            <meter
              className={cn(
                "captain-kpi-meter captain-kpi-meter--paced block w-full",
                meterVariant === "btc" && "captain-kpi-meter--btc",
              )}
              min={0}
              max={100}
              value={meterValue}
              aria-label={`${label}: ${Math.round(meterValue)} percent`}
            />
            <span
              className="captain-kpi-meter-track__pace"
              style={{ left: `${paceValue}%` }}
              aria-hidden
            />
          </div>
        ) : meterValue != null ? (
          <meter
            className={cn(
              "captain-kpi-meter mt-2.5 block w-full",
              meterVariant === "btc" && "captain-kpi-meter--btc",
            )}
            min={0}
            max={100}
            value={meterValue}
            aria-label={`${label}: ${Math.round(meterValue)} percent`}
          />
        ) : null}
        {asOf ? (
          <p
            className={cn(
              "captain-type-chrome mt-1 min-w-0 truncate text-muted-foreground",
              /* Owner: as-of is chrome. Hidden on phone so tiles share a band — not the value scale. */
              isBridge && "max-md:hidden",
            )}
          >
            {asOf}
          </p>
        ) : meterValue != null ? (
          <p
            aria-hidden
            className={cn(
              "captain-type-chrome mt-1 min-w-0 truncate text-muted-foreground invisible",
              isBridge && "max-md:hidden",
            )}
          >
            {"\u00a0"}
          </p>
        ) : null}
      </div>
    </>
  );

  /*
    Metered: hint on the as-of row. Others pin meta to the bottom.
    md+ bridge reserves the caption band so a tile without a hint
    (Committed / month) still shares a baseline with its neighbor.
    Phone hides that empty well (default density).
    z-[3] sits above a stretched tile link when the caption has its own links.
  */
  // Element hints may contain block content (e.g. the top-spend stack);
  // wrapping them in <p> is invalid HTML and breaks hydration.
  const hintClass =
    "captain-type-meta min-w-0 text-pretty text-muted-foreground md:truncate";
  const hintNode = !hint ? null : typeof hint === "string" ? (
    <p className={hintClass} title={hint}>
      <FormattedNumericText text={hint} />
    </p>
  ) : (
    <div className={hintClass}>{hint}</div>
  );

  const caption =
    meterValue != null && (hint || footer) ? (
      <div className="fleet-kpi-caption relative z-[3] flex min-w-0 flex-col gap-1 pt-0.5">
        {hintNode}
        {typeof footer === "string" ? (
          <FormattedNumericText text={footer} className="captain-kpi-subline" />
        ) : (
          footer
        )}
      </div>
    ) : meterValue == null && (isBridge || hint || footer) ? (
      <div
        className={cn(
          "fleet-kpi-caption relative z-[3] flex min-w-0 shrink-0 flex-col justify-end gap-1 pt-2",
          isBridge && "md:min-h-[2.5rem]",
          isBridge && !hint && !footer && "max-md:hidden",
        )}
      >
        {hintNode}
        {typeof footer === "string" ? (
          <FormattedNumericText text={footer} className="captain-kpi-subline" />
        ) : (
          footer
        )}
      </div>
    ) : null;

  const actionDescription = actionAriaLabel ? (
    <span id={actionDescId} className="sr-only">
      {actionAriaLabel}
    </span>
  ) : null;

  if (linked && captionOutside) {
    return (
      <div className={rootClassName}>
        <Link
          href={href}
          className="bridge-cashflow-stretch-link flex min-w-0 flex-1 flex-col"
          aria-describedby={actionAriaLabel ? actionDescId : undefined}
        >
          {body}
          {actionDescription}
        </Link>
        {caption}
      </div>
    );
  }

  if (linked) {
    return (
      <Link
        href={href}
        className={rootClassName}
        aria-describedby={actionAriaLabel ? actionDescId : undefined}
      >
        {body}
        {caption}
        {actionDescription}
      </Link>
    );
  }

  if (pressedButton) {
    return (
      <button
        type="button"
        className={rootClassName}
        onClick={onClick}
        aria-pressed={pressed}
        aria-describedby={actionAriaLabel ? actionDescId : undefined}
      >
        {body}
        {caption}
        {actionDescription}
      </button>
    );
  }

  return (
    <div className={rootClassName}>
      {body}
      {caption}
    </div>
  );
}
