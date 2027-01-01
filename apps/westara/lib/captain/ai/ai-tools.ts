import "server-only";

import { tool } from "ai";
import type { z } from "zod";
import { getAccountsSettings } from "@/lib/captain/accounts";
import { buildAdjustEnvelopeProposalFromOverspend } from "@/lib/captain/ai/ai-adjust-envelope-proposal-shared";
import {
  ASK_TOOL_PAYLOAD_MAX_JSON_CHARS,
  shrinkAskToolPayloadJson,
} from "@/lib/captain/ai/ai-ask-turn-shared";
import {
  buildMarkAttributionProposalFromIntent,
  markAttributionFromIntent,
} from "@/lib/captain/ai/ai-mark-attribution-proposal-shared";
import { pickAskWestaraActionProposal } from "@/lib/captain/ai/ai-rule-proposal-shared";
import {
  type AiScope,
  canEmitAiWriteProposals,
  householdPersonFilterFromAiScope,
  ledgerProposalIfAllowed,
} from "@/lib/captain/ai/ai-scope-shared";
import {
  AI_QUERY_HOLDINGS_MAX,
  projectQueryActuals,
  projectQueryBudgetVariance,
  projectQueryCash,
  projectQueryHoldings,
  projectQueryLogbook,
  projectQueryRules,
} from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  type AiReadToolName,
  type AiReadToolResult,
  askReadToolToModelOutput,
  type ExplainKpiToolInput,
  explainKpiInputSchema,
  invalidToolInput,
  isAiReadToolName,
  queryActualsInputSchema,
  queryBudgetVarianceInputSchema,
  queryCashInputSchema,
  queryCfoPackInputSchema,
  queryHoldingsInputSchema,
  queryLogbookInputSchema,
  queryRulesInputSchema,
  refuseCantSee,
  refuseUnimplementedTool,
  resolveAiToolPeriod,
  runExplainKpiTool,
} from "@/lib/captain/ai/ai-tools-shared";
import {
  type AskArt9ModelMaskContext,
  type AskArt9ModelMaskState,
  buildAskArt9ModelMaskContext,
  createAskArt9ModelMaskState,
} from "@/lib/captain/ai/ask-art9-category-mask-shared";
import { askVisibleBookingRow } from "@/lib/captain/ai/bank-csv-stored-text-shared";
import { getCfoPackSnapshot } from "@/lib/captain/ai/cfo-pack";
import { monthWealthToExplainContext } from "@/lib/captain/ai/explain-my-numbers-prompts-shared";
import { computeBridgeMonthWealthChange } from "@/lib/captain/bridge/bridge-month-wealth-change";
import { getPendingSettlementSnapshot } from "@/lib/captain/bridge/pending-settlement";
import { shouldShowPendingSettlementWhisper } from "@/lib/captain/bridge/pending-settlement-shared";
import { computeTreasuryBreakdown } from "@/lib/captain/bridge/treasury-shared";
import { getBudgetRows } from "@/lib/captain/budget";
import { getNetWorthFleetRows } from "@/lib/captain/budget/budget-cash-fx-networth";
import { computeBudgetEnvelopeSnapshot } from "@/lib/captain/budget/budget-envelope-shared";
import { currentBudgetCalendarPeriod } from "@/lib/captain/budget/budget-period-shared";
import {
  getBudgetRules,
  getBudgetRulesAnalytics,
} from "@/lib/captain/budget/budget-rules";
import {
  buildCategoryBreakdown,
  filterBudgetByYearMonth,
} from "@/lib/captain/budget/budget-shared";
import { getBudgetTransactions } from "@/lib/captain/budget/budget-transactions";
import { getFleetAccountsForLedger } from "@/lib/captain/fleet";
import {
  calculatePortfolioSummary,
  fleetRowsToHoldingInputs,
} from "@/lib/captain/portfolio/calculations";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  calendarPeriodInTimeZone,
  DEFAULT_CAPTAIN_TIMEZONE,
} from "@/lib/captain/profile/timezone-shared";
import { maskAccountsForXaiOutbound } from "@/lib/captain/receivables/receivable-ai-shared";
import { getLogbookRowsPaginated } from "@/lib/captain/reports/logbook";

export type AiToolPeriod = { year: number; month: number };

/**
 * Dispatch a catalog read tool against the current household ledger scope.
 * FIFO / avg cost stay per person; All is marked-value only.
 */
export async function executeAiReadTool(
  toolName: string,
  input: unknown,
  scope: AiScope,
  period: AiToolPeriod,
  question = "",
): Promise<AiReadToolResult> {
  if (!isAiReadToolName(toolName)) {
    return refuseCantSee("unknown");
  }
  try {
    switch (toolName) {
      case "explain_kpi":
        return await runExplainKpi(input, scope, period);
      case "query_actuals":
        return await runQueryActuals(input, scope, period);
      case "query_budget_variance":
        return await runQueryBudgetVariance(input, scope, period);
      case "query_holdings":
        return await runQueryHoldings(scope, question);
      case "query_logbook":
        return await runQueryLogbook(input, scope, period);
      case "query_cash":
        return await runQueryCash(scope, question);
      case "query_rules":
        return await runQueryRules(input, scope, period);
      case "query_cfo_pack":
        return await runQueryCfoPack(input, scope);
      default:
        return refuseUnimplementedTool(toolName);
    }
  } catch {
    return refuseCantSee(toolName);
  }
}

async function runExplainKpi(
  input: unknown,
  scope: AiScope,
  period: AiToolPeriod,
): Promise<AiReadToolResult> {
  const parsed = explainKpiInputSchema.safeParse(input);
  if (!parsed.success) return invalidToolInput("explain_kpi");
  if (parsed.data.topic !== "month-wealth-change") {
    return runExplainKpiTool(parsed.data);
  }
  const filled = await fillMonthWealthExplain(parsed.data, scope, period);
  return runExplainKpiTool(filled);
}

async function fillMonthWealthExplain(
  input: Extract<ExplainKpiToolInput, { topic: "month-wealth-change" }>,
  scope: AiScope,
  period: AiToolPeriod,
) {
  try {
    const { year, month } = resolveAiToolPeriod(input, period);
    const personFilter = householdPersonFilterFromAiScope(scope);
    const [profile, rows] = await Promise.all([
      getCaptainProfile(scope.actorUserId),
      getNetWorthFleetRows(scope.actorUserId, personFilter),
    ]);
    if (rows.length === 0) return input;
    const baseCurrency = profile.baseCurrency;
    const summary = await calculatePortfolioSummary(
      fleetRowsToHoldingInputs(rows),
      baseCurrency,
    );
    const treasury = computeTreasuryBreakdown(
      rows,
      summary.totalMarketValueBase,
      { baseCurrency },
    );
    const current = calendarPeriodInTimeZone(
      profile.timezone?.trim() || DEFAULT_CAPTAIN_TIMEZONE,
    );
    const closed =
      year < current.year || (year === current.year && month < current.month);
    const change = await computeBridgeMonthWealthChange(scope.actorUserId, {
      totalAum: summary.totalMarketValueBase,
      cashAum: treasury.cashValue,
      rows,
      personFilter,
      period: { year, month },
      closed,
    });
    if (!change) return input;
    return {
      ...monthWealthToExplainContext(change),
      baseCurrency: baseCurrency.trim().toUpperCase(),
    };
  } catch {
    return input;
  }
}

/** Month-wealth for the net-worth chip. Null when the books have no rows. */
export async function runMonthWealthAsk(
  scope: AiScope,
  period: AiToolPeriod,
): Promise<Extract<
  ExplainKpiToolInput,
  { topic: "month-wealth-change" }
> | null> {
  const seed: Extract<ExplainKpiToolInput, { topic: "month-wealth-change" }> = {
    topic: "month-wealth-change",
    monthDelta: 0,
    investmentPnl: 0,
    income: 0,
    expense: 0,
    residual: 0,
    residualKind: "none",
    investmentDrivers: [],
    netWorth: 0,
    year: period.year,
    month: period.month,
  };
  const filled = await fillMonthWealthExplain(seed, scope, period);
  if (filled === seed) return null;
  return filled;
}

async function runQueryActuals(
  input: unknown,
  scope: AiScope,
  period: AiToolPeriod,
): Promise<AiReadToolResult> {
  const parsed = queryActualsInputSchema.safeParse(input ?? {});
  if (!parsed.success) return invalidToolInput("query_actuals");
  const { year, month } = resolveAiToolPeriod(parsed.data, period);
  const personFilter = householdPersonFilterFromAiScope(scope);
  const [ledgerRows, accounts, rules] = await Promise.all([
    getBudgetTransactions(
      scope.actorUserId,
      { year, month, category: parsed.data.category },
      personFilter,
    ),
    getFleetAccountsForLedger(scope.actorUserId, personFilter),
    getBudgetRules(scope.actorUserId, personFilter),
  ]);
  const rows = ledgerRows.map(askVisibleBookingRow);
  const output = projectQueryActuals({
    rows,
    accounts: maskAccountsForXaiOutbound(accounts),
    year,
    month,
  });
  const proposalView = ledgerProposalIfAllowed(scope, () =>
    pickAskWestaraActionProposal({
      rows,
      rules,
    }),
  );
  if (proposalView) {
    output.proposal = proposalView.proposal;
    output.samples = proposalView.samples;
  }
  return {
    ok: true,
    tool: "query_actuals",
    output,
  };
}

async function runQueryBudgetVariance(
  input: unknown,
  scope: AiScope,
  period: AiToolPeriod,
): Promise<AiReadToolResult> {
  const parsed = queryBudgetVarianceInputSchema.safeParse(input ?? {});
  if (!parsed.success) return invalidToolInput("query_budget_variance");
  const { year, month } = resolveAiToolPeriod(parsed.data, period);
  const personFilter = householdPersonFilterFromAiScope(scope);
  const rows = await getBudgetRows(scope.actorUserId, personFilter);
  const monthRows = filterBudgetByYearMonth(rows, year, month);
  const output = projectQueryBudgetVariance({
    breakdown: buildCategoryBreakdown(monthRows),
    year,
    month,
  });
  const proposalView = ledgerProposalIfAllowed(scope, () => {
    const envelope = computeBudgetEnvelopeSnapshot(0, monthRows, year, month);
    return buildAdjustEnvelopeProposalFromOverspend({
      overspent: envelope.overspent,
      rows: monthRows,
      year,
      month,
    });
  });
  if (proposalView) {
    output.proposal = proposalView.proposal;
    output.samples = proposalView.samples;
  }
  return {
    ok: true,
    tool: "query_budget_variance",
    output,
  };
}

async function maybeMarkAttributionProposal(
  scope: AiScope,
  question: string,
): Promise<ReturnType<typeof buildMarkAttributionProposalFromIntent>> {
  if (!canEmitAiWriteProposals(scope)) return null;
  if (!markAttributionFromIntent(question)) return null;
  const personFilter = householdPersonFilterFromAiScope(scope);
  const accounts = await getAccountsSettings(scope.actorUserId, personFilter);
  return ledgerProposalIfAllowed(scope, () =>
    buildMarkAttributionProposalFromIntent({
      text: question,
      accounts: maskAccountsForXaiOutbound(accounts).map((account) => ({
        id: account.id,
        name: account.name,
        attribution: account.attribution,
      })),
      canEmit: true,
    }),
  );
}

async function runQueryHoldings(
  scope: AiScope,
  question: string,
): Promise<AiReadToolResult> {
  const personFilter = householdPersonFilterFromAiScope(scope);
  const rows = await getNetWorthFleetRows(scope.actorUserId, personFilter);
  const output = projectQueryHoldings(rows, AI_QUERY_HOLDINGS_MAX, {
    includeAvgCost: scope.filter !== "all",
  });
  const proposalView = await maybeMarkAttributionProposal(scope, question);
  if (proposalView) {
    output.proposal = proposalView.proposal;
    output.samples = proposalView.samples;
  }
  return {
    ok: true,
    tool: "query_holdings",
    output,
  };
}

async function runQueryLogbook(
  input: unknown,
  scope: AiScope,
  period: AiToolPeriod,
): Promise<AiReadToolResult> {
  const parsed = queryLogbookInputSchema.safeParse(input ?? {});
  if (!parsed.success) return invalidToolInput("query_logbook");
  const { year, month } = resolveAiToolPeriod(parsed.data, period);
  const symbol = parsed.data.symbol?.trim() || undefined;
  const personFilter = householdPersonFilterFromAiScope(scope);
  const { rows } = await getLogbookRowsPaginated(
    scope.actorUserId,
    {
      query: symbol,
      years: [year],
      pageSize: 50,
      enrichRealized: true,
    },
    personFilter,
  );
  return {
    ok: true,
    tool: "query_logbook",
    output: projectQueryLogbook({
      rows,
      symbol,
      month,
    }),
  };
}

async function runQueryCash(
  scope: AiScope,
  question: string,
): Promise<AiReadToolResult> {
  const personFilter = householdPersonFilterFromAiScope(scope);
  const [rows, accounts, pending] = await Promise.all([
    getNetWorthFleetRows(scope.actorUserId, personFilter),
    getFleetAccountsForLedger(scope.actorUserId, personFilter),
    getPendingSettlementSnapshot(scope.actorUserId, personFilter),
  ]);
  const output = projectQueryCash({ rows, accounts });
  if (shouldShowPendingSettlementWhisper(pending)) {
    output.unsettledCashDelta = pending.unsettledCashDelta;
    output.unsettledTradeCount = pending.tradeCount;
  }
  const proposalView = await maybeMarkAttributionProposal(scope, question);
  if (proposalView) {
    output.proposal = proposalView.proposal;
    output.samples = proposalView.samples;
  }
  return {
    ok: true,
    tool: "query_cash",
    output,
  };
}

async function runQueryRules(
  input: unknown,
  scope: AiScope,
  period: AiToolPeriod,
): Promise<AiReadToolResult> {
  const parsed = queryRulesInputSchema.safeParse(input ?? {});
  if (!parsed.success) return invalidToolInput("query_rules");
  const { year, month } = resolveAiToolPeriod(parsed.data, period);
  const personFilter = householdPersonFilterFromAiScope(scope);
  const [analytics, rules] = await Promise.all([
    getBudgetRulesAnalytics(scope.actorUserId, year, month, personFilter),
    getBudgetRules(scope.actorUserId, personFilter),
  ]);
  return {
    ok: true,
    tool: "query_rules",
    output: projectQueryRules({ analytics, rules }),
  };
}

async function runQueryCfoPack(
  input: unknown,
  scope: AiScope,
): Promise<AiReadToolResult> {
  const parsed = queryCfoPackInputSchema.safeParse(input ?? {});
  if (!parsed.success) return invalidToolInput("query_cfo_pack");
  const recap = currentBudgetCalendarPeriod(
    new Date(),
    DEFAULT_CAPTAIN_TIMEZONE,
  );
  const personFilter = householdPersonFilterFromAiScope(scope);
  return {
    ok: true,
    tool: "query_cfo_pack",
    output: await getCfoPackSnapshot(scope.actorUserId, personFilter, recap),
  };
}

function askReadTool(input: {
  toolName: AiReadToolName;
  description: string;
  inputSchema: z.ZodTypeAny;
  maskCtx: AskArt9ModelMaskContext;
  maskState: AskArt9ModelMaskState;
  scope: AiScope;
  period: AiToolPeriod;
  question: string;
}) {
  return tool({
    description: input.description,
    inputSchema: input.inputSchema,
    execute: async (toolInput) =>
      executeAiReadTool(
        input.toolName,
        toolInput,
        input.scope,
        input.period,
        input.question,
      ),
    toModelOutput: ({ output }) => {
      const projected = askReadToolToModelOutput(
        output as AiReadToolResult,
        input.maskCtx,
        input.maskState,
      );
      const text = projected.value[0]?.text ?? "";
      if (text.length <= ASK_TOOL_PAYLOAD_MAX_JSON_CHARS) return projected;
      try {
        return {
          type: "content" as const,
          value: [
            {
              type: "text" as const,
              text: shrinkAskToolPayloadJson(JSON.parse(text) as unknown),
            },
          ],
        };
      } catch {
        return projected;
      }
    },
  });
}

/** AI SDK toolset for Ask Westara — household ledger scope. Phase C kinds are proposed, not applied. */
export function buildAskWestaraToolset(
  scope: AiScope,
  period: AiToolPeriod,
  question = "",
  explainContext?: ExplainKpiToolInput | null,
  maskState?: AskArt9ModelMaskState,
) {
  const art9MaskCtx = buildAskArt9ModelMaskContext({
    locale: scope.locale,
    latestUserMessage: question,
    explainContext,
  });
  const art9MaskState = maskState ?? createAskArt9ModelMaskState();
  const shell = (
    toolName: AiReadToolName,
    description: string,
    inputSchema: z.ZodTypeAny,
  ) =>
    askReadTool({
      toolName,
      description,
      inputSchema,
      maskCtx: art9MaskCtx,
      maskState: art9MaskState,
      scope,
      period,
      question,
    });
  return {
    explain_kpi: shell(
      "explain_kpi",
      "Explain a number the tenant already sees: formula, parts, citations. For month-wealth-change pass year and month; the helper fills valuta, holdings catch-up, rest, lots, and snapshot citations.",
      explainKpiInputSchema,
    ),
    query_actuals: shell(
      "query_actuals",
      "List actual spending and income for a month: date, payee, amount, category, account name. No IBAN. Capped. May include a recategorize, create_rule, apply_rule, or link_transfer proposal — the tenant must confirm; never write.",
      queryActualsInputSchema,
    ),
    query_budget_variance: shell(
      "query_budget_variance",
      "Category plan vs actual for a month: planned, actual, variance. May include an adjust_envelope proposal from overspend helpers — the tenant must confirm; never write.",
      queryBudgetVarianceInputSchema,
    ),
    query_holdings: shell(
      "query_holdings",
      "Holdings on Fleet: symbol, class, weight, market value, day %, avg cost, account name. May include a mark_attribution proposal — the tenant must confirm; never write.",
      queryHoldingsInputSchema,
    ),
    query_logbook: shell(
      "query_logbook",
      "Activity trades for a symbol or period: date, type, qty, price, amount, account name, realized P&L when on screen.",
      queryLogbookInputSchema,
    ),
    query_cash: shell(
      "query_cash",
      "Cash balances by account name as shown on Fleet cash. May include a mark_attribution proposal — the tenant must confirm; never write.",
      queryCashInputSchema,
    ),
    query_rules: shell(
      "query_rules",
      "Payee-rule hit rate and rule ids for a month. Payee tokens only as shown on Rules.",
      queryRulesInputSchema,
    ),
    query_cfo_pack: shell(
      "query_cfo_pack",
      "Compute-first household spending figures for the current Me / person / All filter: savings rate 30/90/365, cash runway from trailing-3m consumption, category gravity, income mix, spike bookings, new recurring payees. Use this tool; do not name it or say CFO pack in the reply. Point spike bookings to Actuals and runway/savings to Overview Household cashflow. Never ask for tickers. Not investment or tax advice.",
      queryCfoPackInputSchema,
    ),
  };
}

export type { AiReadToolName, AiReadToolResult };
