/**
 * Client-side optimistic toggle for the per-user automatic AI insights
 * objection (GDPR Art. 21). Pure so the rollback path is unit-testable
 * without a DOM.
 */

export const AI_AUTO_INSIGHTS_SETTINGS_PATH = "/api/settings/ai-auto-insights";
export const AI_AUTO_INSIGHTS_HELP_HREF = "/help?q=grok-privacy";

export type ToggleAutoInsightsInput = {
  /** Value currently shown. */
  previousOff: boolean;
  /** Value the user asked for. */
  nextOff: boolean;
  /** Paints a value immediately (optimistic and rollback). */
  apply: (off: boolean) => void;
  /** Persists the value and resolves with what the server stored. */
  persist: (off: boolean) => Promise<boolean>;
  /** Called once when persisting fails, after the rollback. */
  onError: (error: unknown) => void;
};

/** Applies `nextOff` at once, then confirms or rolls back. Returns the final value. */
export async function toggleAutoInsightsOptimistic({
  previousOff,
  nextOff,
  apply,
  persist,
  onError,
}: ToggleAutoInsightsInput): Promise<boolean> {
  apply(nextOff);
  try {
    const stored = await persist(nextOff);
    if (stored !== nextOff) apply(stored);
    return stored;
  } catch (error) {
    apply(previousOff);
    onError(error);
    return previousOff;
  }
}

/** Reads the stored flag from the PATCH/GET response body. */
export function autoInsightsOffFromResponse(
  body: unknown,
  fallback: boolean,
): boolean {
  if (body && typeof body === "object" && "autoInsightsOff" in body) {
    const value = (body as { autoInsightsOff?: unknown }).autoInsightsOff;
    if (typeof value === "boolean") return value;
  }
  return fallback;
}
