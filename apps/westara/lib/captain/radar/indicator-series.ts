import { computeEmaAligned } from "@/lib/captain/radar/momentum-indicators";

export type IndicatorSeriesPoint = {
  date: string;
  close: number;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
};

/** Rolling RSI(14) and MACD(12,26,9) aligned to each bar. */
export function buildIndicatorSeries(
  priceHistory: { date: string; close: number }[],
): IndicatorSeriesPoint[] {
  if (priceHistory.length < 2) return [];

  const chronological = [...priceHistory].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const closes = chronological.map((p) => p.close);

  const ema12 = computeEmaAligned(closes, 12);
  const ema26 = computeEmaAligned(closes, 26);

  const macdByIndex: Array<number | null> = Array(closes.length).fill(null);
  for (let i = 0; i < closes.length; i++) {
    const fast = ema12[i];
    const slow = ema26[i];
    if (fast != null && slow != null) macdByIndex[i] = fast - slow;
  }

  const macdValues = macdByIndex.filter((v): v is number => v != null);
  const signalAligned: Array<number | null> = Array(closes.length).fill(null);
  if (macdValues.length >= 9) {
    const signalEma = computeEmaAligned(macdValues, 9);
    let macdIdx = 0;
    for (let i = 0; i < closes.length; i++) {
      if (macdByIndex[i] != null) {
        signalAligned[i] = signalEma[macdIdx] ?? null;
        macdIdx += 1;
      }
    }
  }

  return chronological.map((point, i) => ({
    date: point.date,
    close: point.close,
    rsi14: computeRollingRsi(closes, i, 14),
    macd: macdByIndex[i],
    macdSignal: signalAligned[i],
  }));
}

function computeRollingRsi(
  closes: number[],
  index: number,
  period: number,
): number | null {
  if (index < period) return null;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = index - period + 1; i <= index; i++) {
    const change = closes[i] - closes[i - 1];
    if (change >= 0) avgGain += change;
    else avgLoss += Math.abs(change);
  }
  avgGain /= period;
  avgLoss /= period;

  if (avgLoss === 0 && avgGain === 0) return 50;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return Math.round((100 - 100 / (1 + rs)) * 100) / 100;
}
