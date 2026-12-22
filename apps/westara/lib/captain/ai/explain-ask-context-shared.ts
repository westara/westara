/** Client-safe Explain → Ask hidden context serialization. */

import {
  type ExplainKpiToolInput,
  explainKpiInputSchema,
} from "@/lib/captain/ai/ai-tools-shared";
import type { ExplainMyNumbersContext } from "@/lib/captain/ai/explain-my-numbers-prompts-shared";

export function toExplainKpiToolInput(
  context: ExplainMyNumbersContext,
  reportingCurrency?: string,
): ExplainKpiToolInput {
  const baseCurrency = reportingCurrency?.trim().toUpperCase();
  return explainKpiInputSchema.parse({
    ...context,
    ...(baseCurrency ? { baseCurrency } : {}),
  });
}

export function parseExplainAskContext(
  raw: unknown,
): ExplainKpiToolInput | undefined {
  const parsed = explainKpiInputSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}
