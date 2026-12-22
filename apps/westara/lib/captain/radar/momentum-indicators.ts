/** Pure momentum math — safe for client tests and server compute. */

export type MomentumWeights = {
  rsi: number;
  macd: number;
  strength_52w: number;
};

export const DEFAULT_MOMENTUM_WEIGHTS: MomentumWeights = {
  rsi: 0.3,
  macd: 0.3,
  strength_52w: 0.4,
};

export type MacdResult = {
  macd: number;
  signal: number;
  histogram: number;
};

export type MomentumIndicatorResult = {
  rsi14: number;
  macd: number;
  macdSignal: number;
  macdHistogram: number;
  strength52w: number;
  compositeScore: number;
  signal: "strong" | "neutral" | "weak";
};

export function scoreToSignal(score: number): "strong" | "neutral" | "weak" {
  if (score >= 70) return "strong";
  if (score >= 40) return "neutral";
  return "weak";
}

/** EMA series aligned to input length (null until first full period). */
export function computeEmaAligned(
  values: number[],
  period: number,
): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null);
  if (values.length < period) return out;

  const k = 2 / (period + 1);
  let ema = values.slice(0, period).reduce((sum, v) => sum + v, 0) / period;
  out[period - 1] = ema;

  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

export function computeEmaSeries(values: number[], period: number): number[] {
  return computeEmaAligned(values, period).filter(
    (v): v is number => v != null,
  );
}

/** Wilder RSI(14) on close prices — returns last value or null if insufficient data. */
export function computeRSI(closes: number[], period = 14): number | null {
  if (closes.length < period + 1) return null;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const change = closes[i] - closes[i - 1];
    if (change >= 0) avgGain += change;
    else avgLoss += Math.abs(change);
  }
  avgGain /= period;
  avgLoss /= period;

  for (let i = period + 1; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? Math.abs(change) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0 && avgGain === 0) return 50;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

/** MACD(12,26,9) — returns last bar or null. */
export function computeMACD(closes: number[]): MacdResult | null {
  if (closes.length < 35) return null;

  const ema12 = computeEmaAligned(closes, 12);
  const ema26 = computeEmaAligned(closes, 26);
  const macdLine: number[] = [];

  for (let i = 0; i < closes.length; i++) {
    const fast = ema12[i];
    const slow = ema26[i];
    if (fast != null && slow != null) {
      macdLine.push(fast - slow);
    }
  }

  if (macdLine.length < 9) return null;

  const signalSeries = computeEmaSeries(macdLine, 9);
  if (!signalSeries.length) return null;

  const macd = macdLine[macdLine.length - 1];
  const signal = signalSeries[signalSeries.length - 1];
  return {
    macd,
    signal,
    histogram: macd - signal,
  };
}

/** `(price - low) / (high - low) * 100` over lookback window. */
export function compute52wStrength(
  closes: number[],
  lookback = 252,
): number | null {
  if (closes.length < 2) return null;
  const window = closes.slice(-Math.min(lookback, closes.length));
  const last = window[window.length - 1];
  let low = window[0];
  let high = window[0];
  for (const v of window) {
    if (v < low) low = v;
    if (v > high) high = v;
  }
  if (high === low) return 50;
  return ((last - low) / (high - low)) * 100;
}

/** Map MACD histogram to 0–1 (clip normalization). */
export function normalizeMacdHistogram(histogram: number): number {
  const clipped = Math.max(-5, Math.min(5, histogram));
  return (clipped + 5) / 10;
}

export function computeCompositeScore(
  rsi14: number,
  macdHistogram: number,
  strength52w: number,
  weights: MomentumWeights = DEFAULT_MOMENTUM_WEIGHTS,
): number {
  const wSum = weights.rsi + weights.macd + weights.strength_52w;
  const wr = weights.rsi / wSum;
  const wm = weights.macd / wSum;
  const ws = weights.strength_52w / wSum;

  const raw =
    wr * (rsi14 / 100) +
    wm * normalizeMacdHistogram(macdHistogram) +
    ws * (strength52w / 100);

  return Math.round(Math.max(0, Math.min(100, raw * 100)) * 100) / 100;
}

export function computeMomentumFromCloses(
  closes: number[],
  weights: MomentumWeights = DEFAULT_MOMENTUM_WEIGHTS,
): MomentumIndicatorResult | null {
  const rsi14 = computeRSI(closes);
  const macd = computeMACD(closes);
  const strength52w = compute52wStrength(closes);
  if (rsi14 == null || macd == null || strength52w == null) return null;

  const compositeScore = computeCompositeScore(
    rsi14,
    macd.histogram,
    strength52w,
    weights,
  );

  return {
    rsi14: Math.round(rsi14 * 100) / 100,
    macd: Math.round(macd.macd * 10000) / 10000,
    macdSignal: Math.round(macd.signal * 10000) / 10000,
    macdHistogram: Math.round(macd.histogram * 10000) / 10000,
    strength52w: Math.round(strength52w * 100) / 100,
    compositeScore,
    signal: scoreToSignal(compositeScore),
  };
}
