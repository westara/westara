/** Flex SendRequest pacing — 1 / s and 10 / min per token (I3 vendor limits). */

export const IBKR_FLEX_SEND_MIN_MS = 1_000;
export const IBKR_FLEX_SEND_MAX_PER_MIN = 10;
export const IBKR_FLEX_SEND_WINDOW_MS = 60_000;

export function ibkrFlexSendPaceWaitMs(input: {
  nowMs: number;
  recentSendMs: readonly number[];
}): { waitMs: number; nextStamps: number[] } {
  const windowStart = input.nowMs - IBKR_FLEX_SEND_WINDOW_MS;
  const stamps = input.recentSendMs.filter((t) => t > windowStart);
  let waitMs = 0;
  const oldest = stamps[0];
  if (stamps.length >= IBKR_FLEX_SEND_MAX_PER_MIN && oldest != null) {
    waitMs = Math.max(waitMs, oldest + IBKR_FLEX_SEND_WINDOW_MS - input.nowMs);
  }
  const last = stamps[stamps.length - 1];
  if (last != null) {
    waitMs = Math.max(waitMs, last + IBKR_FLEX_SEND_MIN_MS - input.nowMs);
  }
  waitMs = Math.max(0, waitMs);
  const scheduled = input.nowMs + waitMs;
  return {
    waitMs,
    nextStamps: [...stamps, scheduled].slice(-IBKR_FLEX_SEND_MAX_PER_MIN),
  };
}
