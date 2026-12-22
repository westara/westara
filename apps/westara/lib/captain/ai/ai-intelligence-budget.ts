import "server-only";

/**
 * Frozen destination (`/budget/intelligence`). Do not grow features (docs/ai-contract.md).
 */

import { generateText, Output } from "ai";
import { z } from "zod";
import {
  type AiTaskReservation,
  recordAiChatFailure,
  reserveAiTaskBudget,
  resolveXaiKeyForScope,
} from "@/lib/captain/ai/ai-assistant";
import type {
  BudgetIntelligenceRequest,
  BudgetIntelligenceResult,
} from "@/lib/captain/ai/ai-intelligence-shared";
import { buildLocalBudgetIntelligence } from "@/lib/captain/ai/ai-intelligence-shared";
import { aiPersonFilterIncludesOtherPeople } from "@/lib/captain/ai/ai-key-scope";
import { buildBudgetMonthContextBlock } from "@/lib/captain/ai/ai-scoped-budget-context";
import {
  aiTaskMaxOutputTokens,
  reasoningEffortForTaskModel,
  resolveAiTaskModelId,
} from "@/lib/captain/ai/ai-task-registry";
import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  buildAiFailureRecord,
  buildAiUsageRecord,
  logAiSoftFailUsage,
} from "@/lib/captain/ai/ai-usage-telemetry";
import {
  buildArt9XaiOutboundForBudgetIntelligence,
  createArt9XaiOutboundMaskState,
  maskCategoryForXaiOutbound,
} from "@/lib/captain/ai/art9-xai-outbound-shared";
import {
  buildAskArt9ModelMaskContext,
  maskArt9HitsInPastedCsvText,
} from "@/lib/captain/ai/ask-art9-category-mask-shared";
import { createCaptainXaiProvider } from "@/lib/captain/ai/xai-client";
import { getBudgetRows } from "@/lib/captain/budget";
import {
  buildCategoryBreakdown,
  buildMonthlyTrend,
  filterBudgetByYearMonth,
  summarizeMonthTotals,
} from "@/lib/captain/budget/budget-shared";
import { buildXaiProviderOptions } from "@/lib/captain/integrations/xai-integration-shared";

import type { CaptainLocale } from "@/lib/i18n/config";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

const budgetOutputSchema = z.object({
  headline: z.string().min(1).max(160),
  summaryMarkdown: z.string().min(1).max(4000),
  insights: z
    .array(
      z.object({
        title: z.string().max(80),
        detail: z.string().max(400),
        priority: z.enum(["high", "medium", "low"]),
      }),
    )
    .min(1)
    .max(6),
  scenarios: z
    .array(
      z.object({
        name: z.string().max(80),
        monthlyDeltaEur: z.number(),
        narrative: z.string().max(400),
      }),
    )
    .max(4)
    .optional(),
  recommendations: z.array(z.string().max(240)).max(6),
});

function buildBudgetPrompt(
  request: BudgetIntelligenceRequest,
  context: string,
  locale: CaptainLocale,
  pastedCsvForPrompt = "",
): string {
  const pasted = pastedCsvForPrompt;
  const isDe = locale === "de";
  const header = isDe
    ? "Analysiere Haushaltsbudget und Ausgaben für den Captain."
    : "Analyze household budget and spending for the tenant.";
  const yearLine = isDe
    ? `Jahr: ${request.year}${request.month ? ` · Monat: ${request.month}` : ""}.`
    : `Year: ${request.year}${request.month ? ` · Month: ${request.month}` : ""}.`;
  const rowsHeader = isDe ? "Haushaltszeilen (EUR):" : "Household rows (EUR):";
  const scenarioLine =
    request.includeScenarios !== false
      ? isDe
        ? "Füge 2–3 Was-wäre-wenn-Szenarien mit monthlyDeltaEur-Schätzungen hinzu."
        : "Include 2–3 what-if scenarios with monthlyDeltaEur estimates."
      : isDe
        ? "Szenario-Modellierung überspringen."
        : "Skip scenario modeling.";
  const summaryLine = isDe
    ? "Schreibe ruhiges, hochwertiges Markdown in summaryMarkdown. Kein Finanzrat."
    : "Write clear, precise markdown in summaryMarkdown. Not financial advice.";

  const base = [
    header,
    yearLine,
    pasted
      ? isDe
        ? `Eingefügte Bank/CSV-Extrakt:\n${pasted.slice(0, 6000)}`
        : `Pasted bank/CSV extract:\n${pasted.slice(0, 6000)}`
      : "",
    rowsHeader,
    context,
    scenarioLine,
    summaryLine,
  ]
    .filter(Boolean)
    .join("\n\n");

  return isDe ? `${base}\n\nAntworte vollständig auf Deutsch.` : base;
}

export async function generateBudgetIntelligence(
  userId: string,
  request: BudgetIntelligenceRequest,
  locale: CaptainLocale = "en",
): Promise<BudgetIntelligenceResult> {
  const rows = await getBudgetRows(userId);
  const year = request.year;
  const month = request.month;
  const filtered = month
    ? filterBudgetByYearMonth(rows, year, month)
    : rows.filter((r) => r.year === year);

  const formatLoc = formatLocaleForUiLocale(locale);
  const categoryChart = buildCategoryBreakdown(filtered).map((c) => ({
    label: c.category,
    value: c.actual,
    secondary: c.planned,
  }));

  const trendChart = buildMonthlyTrend(rows, year, formatLoc).map((p) => ({
    label: p.label,
    value: p.actual,
    secondary: p.planned,
  }));

  const local = (): BudgetIntelligenceResult => ({
    ...buildLocalBudgetIntelligence(year, month, locale),
    categoryChart:
      categoryChart.length > 0
        ? categoryChart.slice(0, 8)
        : buildLocalBudgetIntelligence(year, month, locale).categoryChart,
    trendChart:
      trendChart.length > 0
        ? trendChart
        : buildLocalBudgetIntelligence(year, month, locale).trendChart,
  });

  // getBudgetRows reads household "Alle": BYOK only when that is own data (P0).
  const keyChoice = await resolveXaiKeyForScope(userId, {
    includesOtherMembers: await aiPersonFilterIncludesOtherPeople(userId, {
      kind: "all",
    }),
  });
  if (keyChoice.kind === "none") return local();

  let reservation: AiTaskReservation;
  try {
    reservation = await reserveAiTaskBudget(userId, "budget_intelligence");
  } catch {
    return local();
  }

  try {
    const modelId = await resolveAiTaskModelId(userId, "budget_intelligence");
    const reasoningEffort = reasoningEffortForTaskModel(
      modelId,
      "budget_intelligence",
    );
    const totals = month
      ? summarizeMonthTotals(filtered)
      : { planned: 0, actual: 0, variance: 0 };

    const isDe = locale === "de";
    const xaiArt9 = buildArt9XaiOutboundForBudgetIntelligence(locale);
    const art9MaskState = createArt9XaiOutboundMaskState();
    // L-49: user-pasted CSV is outbound-only; mask Art. 9 categories and
    // matcher-hit payees before the prompt — never write masks to storage.
    const pastedRedacted = redactIbanLikeTokens(
      request.pastedCsv?.trim() ?? "",
    );
    const pastedForPrompt = pastedRedacted
      ? maskArt9HitsInPastedCsvText(
          pastedRedacted,
          buildAskArt9ModelMaskContext({
            locale,
            latestUserMessage: "",
          }),
          art9MaskState,
        )
      : "";
    const labelCategory = (category: string) =>
      maskCategoryForXaiOutbound(category, xaiArt9, art9MaskState);
    const context = month
      ? buildBudgetMonthContextBlock(rows, year, month, {
          categoryLimit: 12,
          trendMonths: 6,
          xaiArt9,
          art9MaskState,
        })
      : [
          isDe
            ? `Jahr ${year} Summen: Plan=${totals.planned} Ist=${totals.actual} Varianz=${totals.variance}`
            : `Year ${year} totals: planned=${totals.planned} actual=${totals.actual} variance=${totals.variance}`,
          ...filtered
            .slice(0, 40)
            .map(
              (r) =>
                `${r.year}-${String(r.month).padStart(2, "0")} ${labelCategory(r.category)} ${r.flow} plan=${r.planned} actual=${r.actual}`,
            ),
        ].join("\n");

    const telemetryKeySource = keyChoice.kind;

    try {
      const apiKey = keyChoice.apiKey;
      const xai = createCaptainXaiProvider(apiKey);
      const system = isDe
        ? "Du bist der Haushalts-Budget-Analyst von Westara. Gib nur strukturiertes JSON gemäß dem Schema aus. Währung EUR. Nur zu Bildungszwecken — kein Finanzrat. Schreibe alle nutzerseitigen Texte auf Deutsch."
        : "You are the Westara household budget analyst. Output structured JSON only via the schema. EUR currency. Educational only — not financial advice. Write all user-facing prose in English.";
      const prompt = buildBudgetPrompt(
        request,
        context,
        locale,
        pastedForPrompt,
      );
      const startedAt = Date.now();

      const providerOptions = buildXaiProviderOptions(
        modelId,
        reasoningEffort ?? null,
      );
      const result = await generateText({
        model: xai(modelId),
        system,
        prompt,
        output: Output.object({ schema: budgetOutputSchema }),
        maxOutputTokens: aiTaskMaxOutputTokens("budget_intelligence"),
        providerOptions,
      });

      const output = result.output;
      if (!output?.headline) {
        await logAiSoftFailUsage(
          userId,
          {
            task: "budget_intelligence",
            model: modelId,
            startedAt,
            usage: result.usage,
            contextChars: system.length + prompt.length,
            keySource: telemetryKeySource,
          },
          "ai/intelligence/budget",
          reservation,
        );
        return local();
      }

      await reservation.recordUsage(
        buildAiUsageRecord({
          task: "budget_intelligence",
          model: modelId,
          startedAt,
          usage: result.usage,
          contextChars: system.length + prompt.length,
          keySource: telemetryKeySource,
        }),
      );

      return {
        headline: output.headline.trim(),
        summaryMarkdown: output.summaryMarkdown.trim(),
        insights: output.insights,
        categoryChart,
        trendChart,
        scenarios: output.scenarios ?? [],
        recommendations: output.recommendations,
        modelId,
        source: "grok",
      };
    } catch (err) {
      console.error("[ai/intelligence/budget] failed", err);
      await recordAiChatFailure(
        userId,
        buildAiFailureRecord({
          task: "budget_intelligence",
          model: modelId,
          error: err,
          keySource: telemetryKeySource,
        }),
      ).catch((recordErr) => {
        console.error(
          "[ai/intelligence/budget] failed to record failure",
          recordErr,
        );
      });
      return local();
    }
  } finally {
    await reservation.release().catch((err) => {
      console.error(
        "[ai/intelligence/budget] failed to release reservation",
        err,
      );
    });
  }
}
