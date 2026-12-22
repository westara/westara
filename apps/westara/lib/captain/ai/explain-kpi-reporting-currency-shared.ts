/** Reporting currency on Explain → Ask tool input (household base). */

import type { ExplainKpiToolInput } from "@/lib/captain/ai/ai-tools-shared";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";

export function explainKpiReportingCurrency(
  input: ExplainKpiToolInput | null | undefined,
  fallback: string = DEFAULT_PORTFOLIO_BASE,
): string {
  const raw =
    input && "baseCurrency" in input && typeof input.baseCurrency === "string"
      ? input.baseCurrency.trim()
      : "";
  if (raw) return raw.toUpperCase();
  return fallback.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
}
