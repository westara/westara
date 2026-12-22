"use client";

import { IndicatorChart } from "@/components/captain/indicator-chart";
import { MomentumBadge } from "@/components/captain/momentum-badge";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import type { FleetMomentum } from "@/lib/captain/fleet/fleet-shared";
import {
  macdMomentumHint,
  macdMomentumTone,
  momentumSignalLabel,
  POSITION_MOMENTUM_TONE_CLASS,
  rsiMomentumHint,
  rsiMomentumTone,
  strength52wMomentumHint,
  strength52wMomentumTone,
} from "@/lib/captain/fleet/position-momentum-shared";
import type { IndicatorSeriesPoint } from "@/lib/captain/radar/indicator-series";
import { cn } from "@/lib/utils";

type PositionMomentumSectionProps = {
  momentum: FleetMomentum;
  indicatorSeries: IndicatorSeriesPoint[];
  loading?: boolean;
};

export function PositionMomentumSection({
  momentum,
  indicatorSeries,
  loading = false,
}: PositionMomentumSectionProps) {
  const scoreRounded =
    momentum.score != null ? Math.round(momentum.score) : null;
  const scoreMeter =
    scoreRounded != null ? Math.min(100, Math.max(0, scoreRounded)) : undefined;

  return (
    <section className="captain-position-momentum space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="font-[family-name:var(--font-captain-display)] captain-type-label text-[var(--captain-gold-dim)]">
          Momentum
        </p>
        {scoreRounded != null ? <MomentumBadge momentum={momentum} /> : null}
      </div>

      <div className="captain-position-momentum-panel">
        <div className="captain-position-momentum-grid">
          <div className="captain-position-momentum-cell captain-position-momentum-cell--score">
            <p className="captain-position-momentum-label">Score</p>
            <p
              className={cn(
                "captain-position-momentum-value",
                scoreRounded != null && "captain-position-momentum-value--gold",
              )}
              translate="no"
            >
              {scoreRounded != null ? (
                <FormattedAmount text={String(scoreRounded)} />
              ) : (
                "—"
              )}
              {scoreRounded != null ? (
                <span className="captain-position-momentum-suffix">/ 100</span>
              ) : null}
            </p>
            {scoreMeter != null ? (
              <div
                className="captain-position-momentum-meter"
                role="presentation"
                aria-hidden
              >
                <div
                  className="captain-position-momentum-meter-fill"
                  style={{ width: `${scoreMeter}%` }}
                />
              </div>
            ) : null}
            <p className="captain-position-momentum-hint">
              {momentumSignalLabel(momentum)}
            </p>
          </div>

          <MomentumMetricCell
            label="RSI (14)"
            value={
              momentum.rsi14 != null
                ? momentum.rsi14.toFixed(1).replace(".", ",")
                : "—"
            }
            hint={rsiMomentumHint(momentum.rsi14)}
            tone={rsiMomentumTone(momentum.rsi14)}
          />
          <MomentumMetricCell
            label="MACD"
            value={
              momentum.macd != null
                ? momentum.macd.toFixed(2).replace(".", ",")
                : "—"
            }
            hint={macdMomentumHint(momentum.macd, momentum.macdSignal)}
            tone={macdMomentumTone(momentum.macd, momentum.macdSignal)}
          />
          <MomentumMetricCell
            label="52w"
            value={
              momentum.strength52w != null
                ? `${momentum.strength52w.toFixed(1).replace(".", ",")}\u00a0%`
                : "—"
            }
            hint={strength52wMomentumHint(momentum.strength52w)}
            tone={strength52wMomentumTone(momentum.strength52w)}
          />
        </div>
      </div>

      <div className="captain-position-momentum-charts">
        {loading ? (
          <div
            className="captain-position-momentum-chart-skeleton"
            aria-hidden
          />
        ) : (
          <IndicatorChart series={indicatorSeries} variant="calm" />
        )}
      </div>
    </section>
  );
}

function MomentumMetricCell({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint: string;
  tone: keyof typeof POSITION_MOMENTUM_TONE_CLASS;
}) {
  return (
    <div className="captain-position-momentum-cell">
      <p className="captain-position-momentum-label">{label}</p>
      <p
        className={cn(
          "captain-position-momentum-value",
          POSITION_MOMENTUM_TONE_CLASS[tone],
        )}
        translate="no"
      >
        {value === "—" ? value : <FormattedAmount text={value} />}
      </p>
      <p className="captain-position-momentum-hint">{hint}</p>
    </div>
  );
}
