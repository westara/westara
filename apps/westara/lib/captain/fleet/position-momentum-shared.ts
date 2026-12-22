import type { FleetMomentum } from "@/lib/captain/fleet/fleet-shared";

export type PositionMomentumTone =
  | "muted"
  | "gold"
  | "warm"
  | "cool"
  | "neutral";

export function momentumSignalLabel(momentum: FleetMomentum): string {
  if (momentum.score == null) return "Run Scan in Radar";
  const signal =
    momentum.signal ??
    (momentum.score >= 70
      ? "strong"
      : momentum.score >= 40
        ? "neutral"
        : "weak");
  return signal.charAt(0).toUpperCase() + signal.slice(1);
}

export function rsiMomentumTone(
  value: number | null | undefined,
): PositionMomentumTone {
  if (value == null) return "muted";
  if (value >= 70) return "warm";
  if (value <= 30) return "cool";
  return "neutral";
}

export function strength52wMomentumTone(
  value: number | null | undefined,
): PositionMomentumTone {
  if (value == null) return "muted";
  if (value >= 70) return "gold";
  if (value <= 40) return "warm";
  return "neutral";
}

export function macdMomentumTone(
  macd: number | null | undefined,
  signal: number | null | undefined,
): PositionMomentumTone {
  if (macd == null || signal == null) return "muted";
  return macd >= signal ? "gold" : "warm";
}

export function rsiMomentumHint(value: number | null | undefined): string {
  if (value == null) return "Needs price history";
  if (value >= 70) return "Overbought";
  if (value <= 30) return "Oversold";
  return "Neutral";
}

export function macdMomentumHint(
  macd: number | null | undefined,
  signal: number | null | undefined,
): string {
  if (macd == null || signal == null) return "Needs price history";
  return macd >= signal ? "Above signal" : "Below signal";
}

export function strength52wMomentumHint(
  value: number | null | undefined,
): string {
  if (value == null) return "After fleet scan";
  if (value >= 70) return "Near highs";
  if (value <= 40) return "Near lows";
  return "Mid-range";
}

export const POSITION_MOMENTUM_TONE_CLASS: Record<
  PositionMomentumTone,
  string
> = {
  muted: "captain-position-momentum-value--muted",
  gold: "captain-position-momentum-value--gold",
  warm: "captain-position-momentum-value--warm",
  cool: "captain-position-momentum-value--cool",
  neutral: "captain-position-momentum-value--neutral",
};
