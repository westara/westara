/** Client-safe Ask Westara read-tool catalog. */

import { z } from "zod";

import type { AiTaskFeatureGate } from "@/lib/captain/ai/ai-task-registry-shared";
import type {
  QueryActualsOutput,
  QueryBudgetVarianceOutput,
  QueryCashOutput,
  QueryHoldingsOutput,
  QueryLogbookOutput,
  QueryRulesOutput,
} from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  type AskArt9ModelMaskContext,
  type AskArt9ModelMaskState,
  maskAskPayloadForModel,
  withLocalizedCategoryLabels,
} from "@/lib/captain/ai/ask-art9-category-mask-shared";
import type { CfoPackOutput } from "@/lib/captain/ai/cfo-pack-shared";
import {
  explainContextStringArray,
  explainContextStringMin1,
  explainContextStringNullable,
} from "@/lib/captain/ai/explain-context-sanitize-shared";
import type { ExplainKpiBlock } from "@/lib/captain/ai/explain-kpi-shared";
import { buildExplainKpiBlock } from "@/lib/captain/ai/explain-kpi-shared";

export const AI_READ_TOOL_NAMES = [
  "explain_kpi",
  "query_actuals",
  "query_budget_variance",
  "query_holdings",
  "query_logbook",
  "query_cash",
  "query_rules",
  "query_cfo_pack",
] as const;

export type AiReadToolName = (typeof AI_READ_TOOL_NAMES)[number];

export type AiReadToolConfig = {
  name: AiReadToolName;
  creditWeight: number;
  featureGate: AiTaskFeatureGate;
  implemented: boolean;
};

export const AI_READ_TOOL_CATALOG: Record<AiReadToolName, AiReadToolConfig> = {
  explain_kpi: {
    name: "explain_kpi",
    creditWeight: 1,
    featureGate: "ai_insights",
    implemented: true,
  },
  query_actuals: {
    name: "query_actuals",
    creditWeight: 1,
    featureGate: "ai_insights",
    implemented: true,
  },
  query_budget_variance: {
    name: "query_budget_variance",
    creditWeight: 1,
    featureGate: "ai_insights",
    implemented: true,
  },
  query_holdings: {
    name: "query_holdings",
    creditWeight: 1,
    featureGate: "ai_insights",
    implemented: true,
  },
  query_logbook: {
    name: "query_logbook",
    creditWeight: 1,
    featureGate: "ai_insights",
    implemented: true,
  },
  query_cash: {
    name: "query_cash",
    creditWeight: 1,
    featureGate: "ai_insights",
    implemented: true,
  },
  query_rules: {
    name: "query_rules",
    creditWeight: 1,
    featureGate: "ai_insights",
    implemented: true,
  },
  query_cfo_pack: {
    name: "query_cfo_pack",
    creditWeight: 1,
    featureGate: "ai_insights",
    implemented: true,
  },
};

export const AI_TOOL_NOT_IMPLEMENTED = "not_implemented" as const;
export const AI_TOOL_CANT_SEE = "cant_see" as const;

const yearMonthFields = {
  year: z.number().int().optional(),
  month: z.number().int().min(1).max(12).optional(),
};

export const queryActualsInputSchema = z.object({
  ...yearMonthFields,
  category: z.string().max(128).optional(),
});

export const queryBudgetVarianceInputSchema = z.object({
  ...yearMonthFields,
});

export const queryHoldingsInputSchema = z.object({});

export const queryLogbookInputSchema = z.object({
  ...yearMonthFields,
  symbol: z.string().max(32).optional(),
});

export const queryCashInputSchema = z.object({});

export const queryRulesInputSchema = z.object({
  ...yearMonthFields,
});

export const queryCfoPackInputSchema = z.object({
  ...yearMonthFields,
});

export type QueryActualsToolInput = z.infer<typeof queryActualsInputSchema>;
export type QueryBudgetVarianceToolInput = z.infer<
  typeof queryBudgetVarianceInputSchema
>;
export type QueryHoldingsToolInput = z.infer<typeof queryHoldingsInputSchema>;
export type QueryLogbookToolInput = z.infer<typeof queryLogbookInputSchema>;
export type QueryCashToolInput = z.infer<typeof queryCashInputSchema>;
export type QueryRulesToolInput = z.infer<typeof queryRulesInputSchema>;
export type QueryCfoPackToolInput = z.infer<typeof queryCfoPackInputSchema>;

export function resolveAiToolPeriod(
  input: { year?: number; month?: number },
  fallback: { year: number; month: number },
): { year: number; month: number } {
  return {
    year: input.year ?? fallback.year,
    month: input.month ?? fallback.month,
  };
}

const explainKpiReportingCurrencyField = {
  baseCurrency: explainContextStringMin1.optional(),
};

export const explainKpiInputSchema = z.discriminatedUnion("topic", [
  z.object({
    topic: z.literal("month-wealth-change"),
    monthDelta: z.number().finite(),
    investmentPnl: z.number().finite(),
    income: z.number().finite(),
    expense: z.number().finite(),
    residual: z.number().finite(),
    residualKind: z.enum(["none", "cash_in", "new_lots", "mixed"]),
    valuta: z.number().finite().optional(),
    valutaTrades: explainContextStringArray.optional(),
    coverage: z.number().finite().optional(),
    coverageFrom: explainContextStringNullable,
    coverageTo: explainContextStringNullable,
    residualLots: explainContextStringArray.optional(),
    snapshotStart: explainContextStringNullable,
    snapshotEnd: explainContextStringNullable,
    investmentDrivers: explainContextStringArray,
    netWorth: z.number().finite(),
    year: z.number().int(),
    month: z.number().int().min(1).max(12),
    ...explainKpiReportingCurrencyField,
  }),
  z.object({
    topic: z.literal("ready-to-assign"),
    available: z.number().finite(),
    cashOnHand: z.number().finite().nullable(),
    assigned: z.number().finite().nullable().optional(),
    periodLabel: explainContextStringNullable,
    ...explainKpiReportingCurrencyField,
  }),
  z.object({
    topic: z.literal("household-kpi"),
    highlightId: explainContextStringMin1,
    label: explainContextStringMin1,
    value: explainContextStringMin1,
    periodLabel: explainContextStringNullable,
    ...explainKpiReportingCurrencyField,
  }),
  z.object({
    topic: z.literal("total-aum"),
    totalAum: z.number().finite(),
    positionCount: z.number().int().optional(),
    ...explainKpiReportingCurrencyField,
    unsettledCashDelta: z.number().finite().nullable().optional(),
    unsettledTradeLabels: explainContextStringArray.optional(),
  }),
  z.object({
    topic: z.literal("day-change"),
    dayChange: z.number().finite(),
    dayChangePct: z.number().finite(),
    totalAum: z.number().finite().nullable().optional(),
    ...explainKpiReportingCurrencyField,
  }),
  z.object({
    topic: z.literal("reconcile-status"),
    status: z.union([
      z.object({ state: z.literal("all_clear") }),
      z.object({
        state: z.literal("needs_review"),
        unclearedCount: z.number().int().nonnegative(),
        matchPairCount: z.number().int().nonnegative(),
      }),
    ]),
    periodLabel: explainContextStringNullable,
    ...explainKpiReportingCurrencyField,
  }),
  z.object({
    topic: z.literal("forecast-drift"),
    line: explainContextStringMin1,
    netVariance: z.number().finite(),
    expensePlanned: z.number().finite(),
    periodLabel: explainContextStringNullable,
    ...explainKpiReportingCurrencyField,
  }),
  z.object({
    topic: z.literal("autopilot-apply"),
    count: z.number().int().nonnegative(),
    periodLabel: explainContextStringNullable,
    ...explainKpiReportingCurrencyField,
  }),
  z.object({
    topic: z.literal("savings-rate"),
    rate: z.number().finite(),
    income: z.number().finite(),
    consumption: z.number().finite(),
    windowDays: z.number().int().positive(),
    periodLabel: explainContextStringNullable,
    ...explainKpiReportingCurrencyField,
  }),
  z.object({
    topic: z.literal("cash-runway"),
    runwayMonths: z.number().finite().nullable(),
    cashOnHand: z.number().finite(),
    burn: z.number().finite(),
    periodLabel: explainContextStringNullable,
    ...explainKpiReportingCurrencyField,
  }),
  z.object({
    topic: z.literal("category-gravity"),
    category: explainContextStringMin1,
    categoryLabel: explainContextStringMin1.nullable().optional(),
    weightPct: z.number().finite(),
    variance: z.number().finite(),
    periodLabel: explainContextStringNullable,
    ...explainKpiReportingCurrencyField,
  }),
]);

export type ExplainKpiToolInput = z.infer<typeof explainKpiInputSchema>;

export type ExplainKpiToolOutput = {
  label: string;
  value: number | string | null;
  formula: string | null;
  parts: ExplainKpiBlock["parts"];
  citations: ExplainKpiBlock["citations"];
};

export type AiReadToolSuccess =
  | { ok: true; tool: "explain_kpi"; output: ExplainKpiToolOutput }
  | { ok: true; tool: "query_actuals"; output: QueryActualsOutput }
  | {
      ok: true;
      tool: "query_budget_variance";
      output: QueryBudgetVarianceOutput;
    }
  | { ok: true; tool: "query_holdings"; output: QueryHoldingsOutput }
  | { ok: true; tool: "query_logbook"; output: QueryLogbookOutput }
  | { ok: true; tool: "query_cash"; output: QueryCashOutput }
  | { ok: true; tool: "query_rules"; output: QueryRulesOutput }
  | { ok: true; tool: "query_cfo_pack"; output: CfoPackOutput };

export type AiReadToolRefusal = {
  ok: false;
  tool: AiReadToolName | "unknown";
  code:
    | typeof AI_TOOL_NOT_IMPLEMENTED
    | typeof AI_TOOL_CANT_SEE
    | "invalid_input";
};

export type AiReadToolResult = AiReadToolSuccess | AiReadToolRefusal;

function formulaFromBlock(block: ExplainKpiBlock): string | null {
  if (
    block.formulaId === "month-wealth" ||
    block.formulaId === "month-wealth-rest" ||
    block.formulaId === "month-wealth-valuta" ||
    block.formulaId === "month-wealth-valuta-rest"
  ) {
    const extra: string[] = [];
    if (block.parts.some((part) => part.id === "valuta")) extra.push("valuta");
    if (block.parts.some((part) => part.id === "coverage")) {
      extra.push("coverage");
    }
    if (block.parts.some((part) => part.id === "residual")) {
      extra.push("residual");
    }
    return extra.reduce(
      (formula, label) => `${formula} + ${label}`,
      "investment + income − expense",
    );
  }
  if (block.formulaId === "savings-rate") {
    return "(income − consumption) / income";
  }
  if (block.formulaId === "cash-runway") {
    return "cash ÷ trailing 3-month monthly consumption";
  }
  return null;
}

export function runExplainKpiTool(input: unknown): AiReadToolResult {
  const parsed = explainKpiInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      tool: "explain_kpi",
      code: "invalid_input",
    };
  }
  const block = buildExplainKpiBlock(parsed.data);
  return {
    ok: true,
    tool: "explain_kpi",
    output: {
      label: block.topic,
      value: block.value ?? block.valueText,
      formula: formulaFromBlock(block),
      parts: block.parts,
      citations: block.citations,
    },
  };
}

export function refuseUnimplementedTool(
  tool: AiReadToolName,
): AiReadToolRefusal {
  return {
    ok: false,
    tool,
    code: AI_TOOL_NOT_IMPLEMENTED,
  };
}

export function refuseCantSee(
  tool: AiReadToolName | "unknown" = "unknown",
): AiReadToolRefusal {
  return {
    ok: false,
    tool,
    code: AI_TOOL_CANT_SEE,
  };
}

export function invalidToolInput(tool: AiReadToolName): AiReadToolRefusal {
  return {
    ok: false,
    tool,
    code: "invalid_input",
  };
}

export function isAiReadToolName(value: string): value is AiReadToolName {
  return (AI_READ_TOOL_NAMES as readonly string[]).includes(value);
}

/** Mask Art. 9-adjacent strings in tool JSON before it reaches the model. */
export function maskAiReadToolResultForModel(
  result: AiReadToolResult,
  maskCtx: AskArt9ModelMaskContext,
  maskState: AskArt9ModelMaskState,
): AiReadToolResult {
  if (!result.ok) return result;
  const output = maskAskPayloadForModel(
    withLocalizedCategoryLabels(result.output, maskCtx.locale),
    maskCtx,
    maskState,
  );
  return { ok: true, tool: result.tool, output } as AiReadToolResult;
}

export function askReadToolToModelOutput(
  result: AiReadToolResult,
  maskCtx: AskArt9ModelMaskContext,
  maskState: AskArt9ModelMaskState,
): {
  type: "content";
  value: Array<{ type: "text"; text: string }>;
} {
  const forModel = maskAiReadToolResultForModel(result, maskCtx, maskState);
  return {
    type: "content",
    value: [{ type: "text", text: JSON.stringify(forModel) }],
  };
}
