/** 80% and 100% notes for the shared monthly credit meter. */
export function aiCreditMeterNote(input: {
  used: number;
  limit: number;
  remaining: number;
}): "80" | "100" | null {
  if (input.limit <= 0) return null;
  if (input.remaining === 0 || input.used >= input.limit) return "100";
  if (input.used / input.limit >= 0.8) return "80";
  return null;
}
