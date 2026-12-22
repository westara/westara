/**
 * Client-safe: usage tab load phase for Tarif billing.
 * Distinguishes still-loading from truly empty metrics.
 */
export type BillingUsageLoadState = "loading" | "ready" | "error";

/** Usage tab: loading and error win over an empty or filled metric list. */
export function usageMetricsUiPhase(
  state: BillingUsageLoadState,
  metricCount: number,
): "loading" | "error" | "empty" | "metrics" {
  if (state === "loading") return "loading";
  if (state === "error") return "error";
  return metricCount > 0 ? "metrics" : "empty";
}
