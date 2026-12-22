import type { AlertType } from "@/lib/captain/alerts/alerts-shared";

export function evaluateAlertTrigger(
  type: AlertType,
  threshold: number,
  price: number | null,
  score: number | null,
  aumChangePct: number | null,
): { triggered: boolean; observed: number } {
  switch (type) {
    case "price_above":
      if (price == null) return { triggered: false, observed: 0 };
      return { triggered: price > threshold, observed: price };
    case "price_below":
      if (price == null) return { triggered: false, observed: 0 };
      return { triggered: price < threshold, observed: price };
    case "score_above":
      if (score == null) return { triggered: false, observed: 0 };
      return { triggered: score > threshold, observed: score };
    case "score_below":
      if (score == null) return { triggered: false, observed: 0 };
      return { triggered: score < threshold, observed: score };
    case "aum_change":
      if (aumChangePct == null) return { triggered: false, observed: 0 };
      return {
        triggered: Math.abs(aumChangePct) >= threshold,
        observed: aumChangePct,
      };
    default:
      return { triggered: false, observed: 0 };
  }
}

export function isAlertInCooldown(
  lastTriggeredAt: Date | null,
  cooldownMs: number,
  now = Date.now(),
): boolean {
  if (!lastTriggeredAt) return false;
  return now - lastTriggeredAt.getTime() < cooldownMs;
}
