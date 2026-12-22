import "server-only";

import { generateText, Output } from "ai";
import { z } from "zod";
import { getAccountsSettings } from "@/lib/captain/accounts";
import {
  type AiTaskReservation,
  recordAiChatFailure,
  reserveAiTaskBudget,
  resolveXaiKeyForScope,
} from "@/lib/captain/ai/ai-assistant";
import {
  clearCachedAiInsights,
  getCachedAiInsights,
  setCachedAiInsights,
} from "@/lib/captain/ai/ai-insights-cache";
import {
  buildAiInsightsContext,
  buildAiInsightsSystemPrompt,
} from "@/lib/captain/ai/ai-insights-context";
import { aiInsightsFeedbackFingerprint } from "@/lib/captain/ai/ai-insights-fingerprint-shared";
import type {
  AiInsightAction,
  AiInsightCard,
  AiInsightsRequest,
  AiInsightsResult,
} from "@/lib/captain/ai/ai-insights-shared";
import {
  AI_INSIGHTS_YEAR_SCOPE_MONTH,
  buildLocalBridgeInsights,
  buildLocalBudgetInsights,
  buildLocalFleetInsights,
  gateInsightInvestActions,
  sanitizeInsightHref,
  slugifyInsightId,
} from "@/lib/captain/ai/ai-insights-shared";
import { aiPersonFilterIncludesOtherPeople } from "@/lib/captain/ai/ai-key-scope";
import { loadAiLocalInsightsCopy } from "@/lib/captain/ai/ai-local-insights-copy-shared";
import { aiInsightsUserPromptTail } from "@/lib/captain/ai/ai-response-locale-shared";
import {
  aiTaskMaxOutputTokens,
  resolveAiTaskModel,
} from "@/lib/captain/ai/ai-task-registry";
import { redactXaiOutbound } from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  buildAiFailureRecord,
  buildAiUsageRecord,
  logAiSoftFailUsage,
} from "@/lib/captain/ai/ai-usage-telemetry";
import { buildArt9XaiOutboundForInsights } from "@/lib/captain/ai/art9-xai-outbound-shared";
import { createCaptainXaiProvider } from "@/lib/captain/ai/xai-client";
import { getBridgeBarStats, getBridgePageData } from "@/lib/captain/bridge";
import { getBudgetRows } from "@/lib/captain/budget";
import { computeBudgetEnvelopeSnapshot } from "@/lib/captain/budget/budget-envelope-shared";
import { getBudgetRulesAnalytics } from "@/lib/captain/budget/budget-rules";
import {
  filterBudgetByYearMonth,
  summarizeMonthCashFlow,
} from "@/lib/captain/budget/budget-shared";
import { getBudgetTransactions } from "@/lib/captain/budget/budget-transactions";
import { loadFamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-loader";
import { resolveHasPortfolioAccount } from "@/lib/captain/core/family-wealth-onboarding-shared";
import { getFleetRows } from "@/lib/captain/fleet";
import { buildXaiProviderOptions } from "@/lib/captain/integrations/xai-integration-shared";
import { applyCachedPricesToUserHoldings } from "@/lib/captain/pricing/price-service";
import { getCaptainProfile } from "@/lib/captain/profile";
import { canAccessRadarPreviewServer } from "@/lib/captain/radar/radar-preview-access";
import { isSaaS } from "@/lib/deployment/mode";
import { assertPrimaryHouseholdFeature } from "@/lib/entitlements/enforce";
import type { CaptainLocale } from "@/lib/i18n/config";
import {
  DEFAULT_CAPTAIN_LOCALE,
  formatLocaleForUiLocale,
} from "@/lib/i18n/config";
import deMessages from "@/messages/de.json";
import enMessages from "@/messages/en.json";

const insightActionSchema = z.object({
  label: z.string().min(1).max(48),
  kind: z.enum(["link", "ai_followup"]),
  href: z.string().max(256).optional(),
  prompt: z.string().max(500).optional(),
});

const insightCardSchema = z.object({
  id: z.string().min(1).max(64),
  tone: z.enum(["positive", "neutral", "warning", "highlight"]),
  title: z.string().min(1).max(80),
  summary: z.string().min(1).max(400),
  detail: z.string().max(200).nullable().optional(),
  actions: z.array(insightActionSchema).max(3),
});

const insightsOutputSchema = z.object({
  headline: z.string().min(1).max(160),
  cards: z.array(insightCardSchema).min(1).max(5),
});

function normalizeAction(
  action: z.infer<typeof insightActionSchema>,
): AiInsightAction | null {
  if (action.kind === "link") {
    const href = sanitizeInsightHref(action.href);
    if (!href) return null;
    return { label: action.label, kind: "link", href };
  }
  const prompt = action.prompt?.trim() || action.label.trim();
  if (!prompt) return null;
  return { label: action.label, kind: "ai_followup", prompt };
}

function normalizeCard(card: z.infer<typeof insightCardSchema>): AiInsightCard {
  const actions = card.actions
    .map(normalizeAction)
    .filter((action): action is AiInsightAction => action != null);

  return {
    id: slugifyInsightId(card.id),
    tone: card.tone,
    title: card.title.trim(),
    summary: card.summary.trim(),
    detail: card.detail?.trim() ?? null,
    actions,
  };
}

async function resolveUserHasPortfolioAccount(
  userId: string,
): Promise<boolean> {
  const accounts = await getAccountsSettings(userId);
  return resolveHasPortfolioAccount(accounts);
}

async function buildLocalInsights(
  userId: string,
  request: AiInsightsRequest,
  locale: CaptainLocale = DEFAULT_CAPTAIN_LOCALE,
): Promise<AiInsightsResult> {
  const { scope, year, month } = request;
  const now = new Date();
  const localCopy = loadAiLocalInsightsCopy(locale);
  const familyRoot = (locale === "de" ? deMessages : enMessages) as {
    familyWealth?: Record<string, string>;
  };
  const familyCopy = loadFamilyWealthCopy(
    familyRoot.familyWealth ?? enMessages.familyWealth,
  );

  const profile = await getCaptainProfile(userId);
  const currency = profile.baseCurrency;
  const formatLocale = formatLocaleForUiLocale(locale);

  if (scope === "budget") {
    const rows = await getBudgetRows(userId);
    const y = year ?? now.getFullYear();
    const focusCategory = request.focusCategory?.trim() || null;
    // Year-All Actuals: year set, month omitted → year-scoped local briefing
    if (year != null && month == null) {
      const txRows = await getBudgetTransactions(userId, {
        year: y,
        category: focusCategory,
        limit: 200,
      });
      return buildLocalBudgetInsights(rows, y, null, localCopy, {
        currency,
        formatLocale,
        focusCategory,
        transactions: txRows.map((t) => ({
          date: t.date,
          payee: t.payee,
          amount: t.amount,
          flow: t.flow,
          category: t.category,
          importHash: t.importHash,
          bankPayee: t.bankPayee,
        })),
      });
    }
    const m = month ?? now.getMonth() + 1;
    const txRows = await getBudgetTransactions(userId, {
      year: y,
      month: m,
      category: focusCategory,
    });
    return buildLocalBudgetInsights(rows, y, m, localCopy, {
      currency,
      formatLocale,
      focusCategory,
      transactions: txRows.map((t) => ({
        date: t.date,
        payee: t.payee,
        amount: t.amount,
        flow: t.flow,
        category: t.category,
        importHash: t.importHash,
        bankPayee: t.bankPayee,
      })),
    });
  }

  await applyCachedPricesToUserHoldings(userId);
  const [hasPortfolioAccount, showRadarPreview] = await Promise.all([
    resolveUserHasPortfolioAccount(userId),
    canAccessRadarPreviewServer(userId),
  ]);

  if (scope === "bridge") {
    const y = year ?? now.getFullYear();
    const m = month ?? now.getMonth() + 1;
    const [data, bar, rows, analytics] = await Promise.all([
      getBridgePageData(userId),
      getBridgeBarStats(userId),
      getBudgetRows(userId),
      getBudgetRulesAnalytics(userId, y, m),
    ]);
    const monthRows = filterBudgetByYearMonth(rows, y, m);
    const cashFlow = summarizeMonthCashFlow(monthRows);
    const hasHousehold = monthRows.some(
      (row) => row.planned > 0 || row.actual > 0,
    );
    const envelope =
      bar.hasData && bar.treasury.cashValue != null
        ? computeBudgetEnvelopeSnapshot(bar.treasury.cashValue, rows, y, m)
        : null;

    return buildLocalBridgeInsights(
      {
        currency,
        totalAum: data.totalAum,
        dayChangePct: data.dayChangePct,
        btcWeightPct: data.btcWeightPct,
        momentumAvg: data.momentumAvg,
        positionCount: data.positionCount,
        cashPct: data.treasury.cashPct,
        hasPortfolioAccount,
        showRadarPreview,
        household: {
          hasHousehold,
          envelopeAvailable: envelope?.available ?? null,
          cashOnHand: bar.hasData ? bar.treasury.cashValue : null,
          netCashFlow: hasHousehold ? cashFlow.netActual : null,
          rulesHitRatePct: analytics.hitRatePct,
        },
      },
      localCopy,
      familyCopy,
    );
  }

  const rows = await getFleetRows(userId);
  const totalAum = rows.reduce((s, r) => s + (r.marketValue ?? 0), 0);
  const top = [...rows].sort(
    (a, b) => (b.marketValue ?? 0) - (a.marketValue ?? 0),
  )[0];
  const topWeightPct =
    top && totalAum > 0 ? ((top.marketValue ?? 0) / totalAum) * 100 : undefined;

  const scored = rows
    .filter((r) => r.momentum.score != null)
    .sort((a, b) => (b.momentum.score ?? 0) - (a.momentum.score ?? 0));

  const strongest = scored[0];
  const weakest = scored.length > 1 ? scored[scored.length - 1] : undefined;

  return buildLocalFleetInsights(
    {
      positionCount: rows.length,
      topSymbol: top?.symbol,
      topWeightPct,
      hasPortfolioAccount,
      showRadarPreview,
      strongestMomentum: strongest
        ? { symbol: strongest.symbol, score: strongest.momentum.score ?? 0 }
        : undefined,
      weakestMomentum: weakest
        ? { symbol: weakest.symbol, score: weakest.momentum.score ?? 0 }
        : undefined,
    },
    localCopy,
  );
}

function resolveInsightsPeriod(request: AiInsightsRequest): {
  year: number;
  month: number;
} {
  const now = new Date();
  const year = request.year ?? now.getFullYear();
  // Budget year-All: explicit year, no month → cache/context month sentinel 0
  if (
    request.scope === "budget" &&
    request.year != null &&
    request.month == null
  ) {
    return { year, month: AI_INSIGHTS_YEAR_SCOPE_MONTH };
  }
  return {
    year,
    month: request.month ?? now.getMonth() + 1,
  };
}

export async function generateCaptainAiInsights(
  userId: string,
  request: AiInsightsRequest,
  locale: CaptainLocale = DEFAULT_CAPTAIN_LOCALE,
): Promise<AiInsightsResult> {
  const { year, month } = resolveInsightsPeriod(request);
  const attachFingerprint = (result: AiInsightsResult): AiInsightsResult => ({
    ...result,
    feedbackFingerprint: aiInsightsFeedbackFingerprint({
      scope: request.scope,
      year,
      month,
      locale,
      focusCategory: request.focusCategory,
    }),
  });
  const localFallback = async () =>
    attachFingerprint(await buildLocalInsights(userId, request, locale));

  // Context loaders read household "Alle": BYOK only when that is own data (P0).
  const keyChoice = await resolveXaiKeyForScope(userId, {
    includesOtherMembers: await aiPersonFilterIncludesOtherPeople(userId, {
      kind: "all",
    }),
  });
  if (keyChoice.kind === "none") {
    return await localFallback();
  }

  if (isSaaS()) {
    try {
      await assertPrimaryHouseholdFeature(userId, "ai_insights");
    } catch {
      const local = await localFallback();
      return { ...local, planUpgradeFriction: "ai_insights" as const };
    }
  }

  const focusCategory = request.focusCategory?.trim() || null;
  // Category focus must not overwrite the generic period cache row.
  const skipPeriodCache = request.scope === "budget" && Boolean(focusCategory);

  if (!request.forceRefresh && !skipPeriodCache) {
    const cached = await getCachedAiInsights(
      userId,
      request.scope,
      year,
      month,
      locale,
    );
    if (cached?.source === "grok") {
      // Re-gate log-trade CTAs against current accounts (account setup may have changed).
      const gated =
        request.scope === "budget"
          ? cached
          : gateInsightInvestActions(
              cached,
              await resolveUserHasPortfolioAccount(userId),
              loadAiLocalInsightsCopy(locale),
            );
      return attachFingerprint(gated);
    }
  } else if (request.forceRefresh && !skipPeriodCache) {
    await clearCachedAiInsights(userId, request.scope, year, month);
  }

  let reservation: AiTaskReservation;
  try {
    reservation = await reserveAiTaskBudget(userId, "insights");
  } catch {
    return await localFallback();
  }

  try {
    const bundle = await buildAiInsightsContext(
      userId,
      request.scope,
      year,
      month,
      locale,
      {
        focusCategory,
        xaiArt9: buildArt9XaiOutboundForInsights(locale, {
          forceRefresh: request.forceRefresh,
          focusCategory,
        }),
      },
    );

    const taskModel = await resolveAiTaskModel(userId, "insights");
    const modelId = taskModel.modelId;
    const telemetryKeySource = keyChoice.kind;

    try {
      const apiKey = keyChoice.apiKey;
      const xai = createCaptainXaiProvider(apiKey);
      const system = buildAiInsightsSystemPrompt(bundle, locale);
      const startedAt = Date.now();

      const tail = aiInsightsUserPromptTail(locale);
      const userPrompt =
        locale === "de"
          ? focusCategory
            ? `Erzeuge 2–4 Insight-Karten mit Fokus auf die Kategorie „${focusCategory}“. Karte 1: ein Gewinn mit konkreter Zahl. Karte 2: ein Wachpunkt mit Payee/Kategorie und €. Karte 3: ein nächster Schritt mit Link. ${tail}`
            : `Erzeuge 2–4 Insight-Karten. Karte 1: ein Gewinn mit konkreter Zahl aus den Daten. Karte 2: ein Wachpunkt mit benannter Kategorie oder Payee und €. Karte 3: ein nächster Schritt mit Link zu /budget/spend. ${tail}`
          : focusCategory
            ? `Produce 2–4 insight cards focused on the “${focusCategory}” category. Card 1: one win with a concrete number. Card 2: one watch with payee/category and €. Card 3: one next step with a link. ${tail}`
            : `Produce 2–4 insight cards. Card 1: one win with a concrete number from the data. Card 2: one watch with a named category or payee and €. Card 3: one next step linking to /budget/spend. ${tail}`;

      const providerOptions = buildXaiProviderOptions(
        modelId,
        taskModel.reasoningEffort ?? null,
      );
      const result = await generateText({
        model: xai(modelId),
        ...redactXaiOutbound({ system, prompt: userPrompt }),
        output: Output.object({ schema: insightsOutputSchema }),
        maxOutputTokens: aiTaskMaxOutputTokens("insights"),
        providerOptions,
      });

      const output = result.output;
      const cards = (output?.cards ?? [])
        .map(normalizeCard)
        .filter((card) => card.summary.length > 0);

      if (!output?.headline?.trim() || cards.length === 0) {
        await logAiSoftFailUsage(
          userId,
          {
            task: "insights",
            model: modelId,
            startedAt,
            usage: result.usage,
            contextChars: system.length,
            keySource: telemetryKeySource,
          },
          "ai/insights",
          reservation,
        );
        return await localFallback();
      }

      const hasPortfolioAccount = await resolveUserHasPortfolioAccount(userId);
      const insightsResult = gateInsightInvestActions(
        {
          headline: output.headline.trim(),
          periodLabel: bundle.periodLabel,
          source: "grok",
          cards,
        },
        hasPortfolioAccount,
        loadAiLocalInsightsCopy(locale),
      );

      await reservation.recordUsage(
        buildAiUsageRecord({
          task: "insights",
          model: modelId,
          startedAt,
          usage: result.usage,
          contextChars: system.length,
          keySource: telemetryKeySource,
        }),
      );
      if (!skipPeriodCache) {
        await setCachedAiInsights(
          userId,
          request.scope,
          year,
          month,
          insightsResult,
          locale,
        );
      }

      return attachFingerprint(insightsResult);
    } catch (err) {
      console.error("[ai/insights] generation failed", err);
      await recordAiChatFailure(
        userId,
        buildAiFailureRecord({
          task: "insights",
          model: modelId,
          error: err,
          keySource: telemetryKeySource,
        }),
      ).catch((recordErr) => {
        console.error("[ai/insights] failed to record failure", recordErr);
      });
      return await localFallback();
    }
  } finally {
    await reservation.release().catch((err) => {
      console.error("[ai/insights] failed to release reservation", err);
    });
  }
}
