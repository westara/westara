import "server-only";

/**
 * Parked under Radar as optional research (docs/ai-contract.md).
 * Not part of Ask Westara — must not share tools, prompts, or sheet.
 */

import { generateText, Output } from "ai";
import { z } from "zod";
import {
  recordAiChatFailure,
  requireXaiApiKey,
  reserveAiTaskBudget,
  resolveXaiKeyForScope,
} from "@/lib/captain/ai/ai-assistant";
import type {
  CaptainVerdict,
  StockIntelligenceRequest,
  StockIntelligenceResult,
} from "@/lib/captain/ai/ai-intelligence-shared";
import { aiScopeIncludesOtherPeople } from "@/lib/captain/ai/ai-key-scope";
import type { XaiKeyChoice } from "@/lib/captain/ai/ai-key-scope-shared";
import { classifyAiStreamError } from "@/lib/captain/ai/ai-stream-error";
import {
  aiTaskMaxOutputTokens,
  reasoningEffortForTaskModel,
  resolveAiTaskModelId,
} from "@/lib/captain/ai/ai-task-registry";
import { redactXaiOutbound } from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  buildAiFailureRecord,
  buildAiUsageRecord,
  logAiSoftFailUsage,
} from "@/lib/captain/ai/ai-usage-telemetry";
import { createCaptainXaiProvider } from "@/lib/captain/ai/xai-client";
import { getFleetRows } from "@/lib/captain/fleet";
import {
  buildXaiProviderOptions,
  classifyXaiErrorMessage,
  type XaiErrorKind,
} from "@/lib/captain/integrations/xai-integration-shared";
import { applyCachedPricesToUserHoldings } from "@/lib/captain/pricing/price-service";
import { getXaiIntegrationSettings } from "@/lib/captain/profile/user-settings";
import { type CaptainLocale, DEFAULT_CAPTAIN_LOCALE } from "@/lib/i18n/config";

/** Thrown when live stock intelligence cannot run (no silent demo fallback). */
export class StockIntelligenceGenerateError extends Error {
  readonly kind: XaiErrorKind;

  constructor(kind: XaiErrorKind, message: string) {
    super(message);
    this.name = "StockIntelligenceGenerateError";
    this.kind = kind;
  }
}

const verdictSchema = z.enum([
  "strong_buy",
  "buy",
  "hold",
  "sell",
  "strong_sell",
]);

const stockOutputSchema = z.object({
  verdict: verdictSchema,
  confidencePct: z.number().min(0).max(100),
  headline: z.string().max(160),
  summaryMarkdown: z.string().max(4000),
  keyReasons: z.array(z.string().max(240)).min(2).max(6),
  risks: z.array(z.string().max(240)).min(1).max(5),
  riskRewardRatio: z.string().max(40),
  suggestedPositionPct: z.number().min(0).max(25),
  sentimentScore: z.number().min(-100).max(100),
  crowdPsychology: z.string().max(600),
  momentumSummary: z.string().max(600),
  macroOverlay: z.string().max(600),
  simulateTradeType: z.enum(["buy", "sell", "hold"]),
});

const pulseStanceSchema = z.enum(["watch", "interest", "fade", "hold_thesis"]);

const pulseOutputSchema = z.object({
  stance: pulseStanceSchema,
  confidencePct: z.number().min(0).max(100),
  oneLiner: z.string().max(160),
  momentumNote: z.string().max(280),
  psychologyNote: z.string().max(280),
  invalidation: z.string().max(200),
});

function stanceToVerdict(
  stance: z.infer<typeof pulseStanceSchema>,
): CaptainVerdict {
  if (stance === "interest") return "buy";
  if (stance === "fade") return "sell";
  return "hold";
}

function pulseToStockResult(
  symbol: string,
  output: z.infer<typeof pulseOutputSchema>,
  modelId: string,
  locale: CaptainLocale,
): StockIntelligenceResult {
  const isDe = locale === "de";
  const verdict = stanceToVerdict(output.stance);
  return {
    symbol: symbol.toUpperCase(),
    verdict,
    confidencePct: output.confidencePct,
    headline: output.oneLiner.trim(),
    summaryMarkdown: isDe
      ? `### Watchlist-Puls\n\n**Stance:** ${output.stance}\n\n${output.oneLiner.trim()}`
      : `### Watchlist pulse\n\n**Stance:** ${output.stance}\n\n${output.oneLiner.trim()}`,
    keyReasons: [output.momentumNote.trim(), output.psychologyNote.trim()],
    risks: [output.invalidation.trim()].filter(Boolean),
    riskRewardRatio: "n/a (pulse)",
    suggestedPositionPct: 0,
    sentimentScore:
      output.stance === "interest" ? 25 : output.stance === "fade" ? -20 : 5,
    crowdPsychology: output.psychologyNote.trim(),
    momentumSummary: output.momentumNote.trim(),
    macroOverlay: isDe
      ? "Puls überspringt Makro-Tiefe — Deep Scan für volles Briefing."
      : "Pulse skips macro depth — use Deep scan for a full briefing.",
    simulateTradeType: verdict === "sell" ? "sell" : "hold",
    modelId,
    source: "grok",
  };
}

async function persistStockScansBestEffort(
  userId: string,
  results: StockIntelligenceResult[],
): Promise<void> {
  try {
    const { upsertWatchlistStockScans } = await import(
      "@/lib/captain/radar/watchlist-stock-scan"
    );
    await upsertWatchlistStockScans(userId, results);
  } catch (persistErr) {
    console.error(
      "[ai/intelligence/stock] failed to persist watchlist scans",
      persistErr,
    );
  }
}

async function buildFleetContext(
  userId: string,
  symbols: string[],
  includePortfolio: boolean,
): Promise<string> {
  if (!includePortfolio) return "Portfolio context: omitted by captain.";

  await applyCachedPricesToUserHoldings(userId);
  const rows = await getFleetRows(userId);
  const total = rows.reduce((s, r) => s + (r.marketValue ?? 0), 0);
  const upper = new Set(symbols.map((s) => s.toUpperCase()));

  const focused = rows.filter((r) => upper.has(r.symbol.toUpperCase()));
  const lines = (focused.length > 0 ? focused : rows).slice(0, 12).map((r) => {
    const weight =
      total > 0 && r.marketValue != null
        ? ((r.marketValue / total) * 100).toFixed(1)
        : "?";
    const mom = r.momentum.score ?? "n/a";
    return `${r.symbol} weight=${weight}% mom=${mom} pnl%=${r.unrealizedPct ?? "n/a"}`;
  });

  return ["Portfolio context (equities % only):", ...lines].join("\n");
}

export async function generateStockIntelligence(
  userId: string,
  request: StockIntelligenceRequest,
  locale: CaptainLocale = DEFAULT_CAPTAIN_LOCALE,
): Promise<StockIntelligenceResult[]> {
  const isPulse = request.mode === "pulse";
  const isDe = locale === "de";
  const task = isPulse ? "stock_pulse" : "stock_intelligence";

  // P0 / Legal R-b: the portfolio block comes from the actor's own Fleet rows,
  // which can include joint/partner-labelled depots. Those never go via the
  // member's own xAI key: platform key with the block, or own key without it.
  const wantsPortfolio = request.includePortfolioContext !== false;
  const portfolioIncludesOthers =
    wantsPortfolio &&
    (await aiScopeIncludesOtherPeople({
      actorUserId: userId,
      filterUserIds: [userId],
    }));
  let includePortfolio = wantsPortfolio;
  let keyChoice: XaiKeyChoice = await resolveXaiKeyForScope(userId, {
    includesOtherMembers: portfolioIncludesOthers,
  });
  if (
    keyChoice.kind === "none" &&
    keyChoice.reason === "byok_household_scope"
  ) {
    includePortfolio = false;
    keyChoice = await resolveXaiKeyForScope(userId, {
      includesOtherMembers: false,
    });
  }

  // No silent offline stubs — surface setup / plan / quota / API errors to the client.
  if (keyChoice.kind === "none") {
    try {
      await requireXaiApiKey(userId);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "No xAI API key configured";
      throw new StockIntelligenceGenerateError(
        classifyXaiErrorMessage(message),
        message,
      );
    }
    throw new StockIntelligenceGenerateError(
      "no_key",
      "No xAI API key configured. Upgrade to Pro for included Grok, or check status under Integrations → AI.",
    );
  }

  const reservation = await reserveAiTaskBudget(userId, task);
  try {
    const settings = await getXaiIntegrationSettings(userId);
    const useHeavyForTrading = isPulse
      ? false
      : (request.useHeavyForTrading ?? settings.useHeavyForTrading);
    const modelId = await resolveAiTaskModelId(userId, task, {
      useHeavyForTrading,
    });
    const reasoningEffort = reasoningEffortForTaskModel(modelId, task, {
      useHeavyForTrading,
    });
    const fleetContext = await buildFleetContext(
      userId,
      request.symbols,
      includePortfolio,
    );

    const results: StockIntelligenceResult[] = [];
    const telemetryKeySource = keyChoice.kind;
    const apiKey = keyChoice.apiKey;

    let lastFailure: { kind: XaiErrorKind; message: string } | null = null;
    // One reserved charge for the whole request, even when up to 3 symbols each
    // call Grok; later symbol rows carry 0 billed credits.

    for (const raw of request.symbols.slice(0, 3)) {
      const sym = raw.trim().toUpperCase();
      if (!sym) continue;

      try {
        const xai = createCaptainXaiProvider(apiKey);
        const system = isPulse
          ? isDe
            ? [
                "Du bist der knappe Watchlist-Puls-Analyst von Westara.",
                "Nur kurze Stance + Momentum + Psychologie + Invalidierung. Kein langes Essay.",
                "Keine Finanzberatung. JSON gemäß Schema. Alle Prosa-Felder auf Deutsch.",
              ].join(" ")
            : [
                "You are Westara brief watchlist pulse analyst.",
                "Only short stance + momentum + psychology + invalidation. No long essay.",
                "Not financial advice. JSON via schema. All prose fields in English.",
              ].join(" ")
          : isDe
            ? [
                "Du bist der Stock-War-Room-Analyst von Westara.",
                "Synthetisiere Crowd-Psychologie und Sentiment-Narrative (modell-inferiert — keine Live-X-API).",
                "Verbinde Momentum, fundamentalähnliches Reasoning, Makro-Overlay und Flotten-Gewichts-Kontext.",
                "Nur zu Bildungszwecken — keine Finanzberatung. JSON gemäß Schema.",
                "Schreibe alle nutzerseitigen Textfelder (headline, summaryMarkdown, keyReasons, risks, crowdPsychology, momentumSummary, macroOverlay) auf Deutsch.",
              ].join(" ")
            : [
                "You are the Westara Stock War Room analyst.",
                "Synthesize crowd psychology and sentiment narratives (model-inferred — no live X API).",
                "Blend momentum, fundamentals-style reasoning, macro overlay, and fleet weight context.",
                "Educational only — not financial advice. Output JSON via schema.",
                "Write all user-facing prose fields (headline, summaryMarkdown, keyReasons, risks, crowdPsychology, momentumSummary, macroOverlay) in English.",
              ].join(" ");
        const prompt = isPulse
          ? [
              `Symbol: ${sym}`,
              fleetContext,
              isDe
                ? "Stance (watch|interest|fade|hold_thesis), Konfidenz, oneLiner, momentumNote, psychologyNote, invalidation — knappe Sätze."
                : "Stance (watch|interest|fade|hold_thesis), confidence, oneLiner, momentumNote, psychologyNote, invalidation — short sentences.",
            ].join("\n\n")
          : [
              `Symbol: ${sym}`,
              fleetContext,
              isDe
                ? "Liefere Verdict mit Konfidenz %, Chance/Risiko, vorgeschlagener Positionsgröße % des Aktienbuchs. Prosa auf Deutsch."
                : "Deliver Verdict with confidence %, risk/reward, suggested position size % of equities book.",
            ].join("\n\n");
        const startedAt = Date.now();
        if (isPulse) {
          // Latency-sensitive: flagship needs low effort (omit = high).
          const pulseProviderOptions = buildXaiProviderOptions(
            modelId,
            reasoningEffort ?? null,
          );
          const result = await generateText({
            model: xai(modelId),
            ...redactXaiOutbound({ system, prompt }),
            output: Output.object({ schema: pulseOutputSchema }),
            maxOutputTokens: aiTaskMaxOutputTokens(task),
            providerOptions: pulseProviderOptions,
          });
          const output = result.output;
          if (!output) {
            await logAiSoftFailUsage(
              userId,
              {
                task,
                model: modelId,
                startedAt,
                usage: result.usage,
                contextChars: system.length + prompt.length,
                keySource: telemetryKeySource,
              },
              "ai/intelligence/stock",
              reservation,
            );
            lastFailure = {
              kind: "unknown",
              message: isDe
                ? `Leere Grok-Antwort für ${sym}`
                : `Empty Grok response for ${sym}`,
            };
            continue;
          }
          await reservation.recordUsage(
            buildAiUsageRecord({
              task,
              model: modelId,
              startedAt,
              usage: result.usage,
              contextChars: system.length + prompt.length,
              keySource: telemetryKeySource,
            }),
          );
          results.push(pulseToStockResult(sym, output, modelId, locale));
        } else {
          const deepProviderOptions = buildXaiProviderOptions(
            modelId,
            reasoningEffort ?? null,
          );
          const result = await generateText({
            model: xai(modelId),
            ...redactXaiOutbound({ system, prompt }),
            output: Output.object({ schema: stockOutputSchema }),
            maxOutputTokens: aiTaskMaxOutputTokens(task),
            providerOptions: deepProviderOptions,
          });
          const output = result.output;
          if (!output) {
            await logAiSoftFailUsage(
              userId,
              {
                task,
                model: modelId,
                startedAt,
                usage: result.usage,
                contextChars: system.length + prompt.length,
                keySource: telemetryKeySource,
              },
              "ai/intelligence/stock",
              reservation,
            );
            lastFailure = {
              kind: "unknown",
              message: isDe
                ? `Leere Grok-Antwort für ${sym}`
                : `Empty Grok response for ${sym}`,
            };
            continue;
          }
          await reservation.recordUsage(
            buildAiUsageRecord({
              task,
              model: modelId,
              startedAt,
              usage: result.usage,
              contextChars: system.length + prompt.length,
              keySource: telemetryKeySource,
            }),
          );
          results.push({
            symbol: sym,
            verdict: output.verdict as CaptainVerdict,
            confidencePct: output.confidencePct,
            headline: output.headline.trim(),
            summaryMarkdown: output.summaryMarkdown.trim(),
            keyReasons: output.keyReasons,
            risks: output.risks,
            riskRewardRatio: output.riskRewardRatio,
            suggestedPositionPct: output.suggestedPositionPct,
            sentimentScore: output.sentimentScore,
            crowdPsychology: output.crowdPsychology,
            momentumSummary: output.momentumSummary,
            macroOverlay: output.macroOverlay,
            simulateTradeType: output.simulateTradeType,
            modelId,
            source: "grok",
          });
        }
      } catch (err) {
        console.error("[ai/intelligence/stock] failed", sym, err);
        await recordAiChatFailure(
          userId,
          buildAiFailureRecord({
            task,
            model: modelId,
            error: err,
            keySource: telemetryKeySource,
          }),
        ).catch((recordErr) => {
          console.error(
            "[ai/intelligence/stock] failed to record failure",
            recordErr,
          );
        });
        const kind = classifyAiStreamError(err);
        const message =
          err instanceof Error
            ? err.message
            : isDe
              ? `Analyse fehlgeschlagen für ${sym}`
              : `Analysis failed for ${sym}`;
        lastFailure = { kind, message };
      }
    }

    if (results.length === 0) {
      throw new StockIntelligenceGenerateError(
        lastFailure?.kind ?? "unknown",
        lastFailure?.message ??
          (isDe ? "Aktienanalyse fehlgeschlagen" : "Stock analysis failed"),
      );
    }

    await persistStockScansBestEffort(userId, results);
    return results;
  } finally {
    await reservation.release().catch((err) => {
      console.error(
        "[ai/intelligence/stock] failed to release reservation",
        err,
      );
    });
  }
}
