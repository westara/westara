/**
 * Visible progress steps in the Ask panel (P4 §4c), built only from the
 * streaming message's `tool-<name>` parts. Data steps only: there are no web,
 * news or search tools, so no step may say so.
 */

import type { AiChatContextMode } from "@/lib/captain/ai/ai-chat-context-shared";
import type { AiReadToolName } from "@/lib/captain/ai/ai-tools-shared";

/** i18n keys under `aiAssistant.steps`. */
export const ASK_STEP_KEYS = [
  "readingView",
  "checkingContracts",
  "readingAccounts",
  "readingBookings",
  "comparingPlan",
  "readingHoldings",
  "readingTrades",
  "readingRules",
  "calculatingCashflow",
  "explainingFigure",
] as const;

export type AskStepKey = (typeof ASK_STEP_KEYS)[number];

export const ASK_TOOL_STEP: Readonly<Record<AiReadToolName, AskStepKey>> = {
  query_cash: "readingAccounts",
  query_actuals: "readingBookings",
  query_budget_variance: "comparingPlan",
  query_holdings: "readingHoldings",
  query_logbook: "readingTrades",
  query_rules: "readingRules",
  query_cfo_pack: "calculatingCashflow",
  explain_kpi: "explainingFigure",
};

export function askStepForTool(name: string): AskStepKey {
  return (ASK_TOOL_STEP as Record<string, AskStepKey>)[name] ?? "readingView";
}

export type AskToolCall = { name: string; done: boolean };

export type AskStep = { key: AskStepKey; done: boolean };

type ToolPartLike = {
  type?: unknown;
  toolName?: unknown;
  state?: unknown;
};

/** Tool calls on a UI message, in order (`tool-<name>` and `dynamic-tool`). */
export function askToolCallsFromParts(
  parts: readonly ToolPartLike[] | undefined,
): AskToolCall[] {
  const calls: AskToolCall[] = [];
  for (const part of parts ?? []) {
    if (typeof part.type !== "string") continue;
    let name: string | null = null;
    if (part.type.startsWith("tool-")) {
      name = part.type.slice("tool-".length).split(":")[0] ?? null;
    } else if (
      part.type === "dynamic-tool" &&
      typeof part.toolName === "string"
    ) {
      name = part.toolName;
    }
    if (!name) continue;
    const done =
      part.state === "output-available" || part.state === "output-error";
    calls.push({ name, done });
  }
  return calls;
}

/**
 * Steps for the thinking row. One chip per distinct step, in call order.
 * Contracts mode starts with „Prüfe Verträge“ (the contracts are already in
 * the prompt). No tool yet: the generic „Lese die Daten dieser Ansicht“.
 */
export function buildAskSteps(input: {
  calls: readonly AskToolCall[];
  mode?: AiChatContextMode | null;
  /** Shown before the first tool part arrives. */
  pendingKey?: AskStepKey | null;
}): AskStep[] {
  const steps: AskStep[] = [];
  const index = new Map<AskStepKey, number>();
  const push = (key: AskStepKey, done: boolean) => {
    const at = index.get(key);
    if (at != null) {
      const prev = steps[at];
      if (prev) prev.done = prev.done && done;
      return;
    }
    index.set(key, steps.length);
    steps.push({ key, done });
  };
  if (input.mode === "contracts") {
    push("checkingContracts", input.calls.length > 0);
  }
  for (const call of input.calls) push(askStepForTool(call.name), call.done);
  if (steps.length === 0) push(input.pendingKey ?? "readingView", false);
  return steps;
}
