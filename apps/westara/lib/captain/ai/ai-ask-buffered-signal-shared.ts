/** Abort signal for buffered Explain first-turn Ask (client disconnect + timeout). */

export const AI_ASK_BUFFERED_TURN_TIMEOUT_MS = 45_000;

export function buildAskBufferedAbortSignal(
  requestSignal?: AbortSignal | null,
): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(AI_ASK_BUFFERED_TURN_TIMEOUT_MS);
  if (!requestSignal) return timeoutSignal;
  return AbortSignal.any([requestSignal, timeoutSignal]);
}

export function isAskBufferedAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = (error as { name?: string }).name;
  return name === "AbortError" || name === "TimeoutError";
}
