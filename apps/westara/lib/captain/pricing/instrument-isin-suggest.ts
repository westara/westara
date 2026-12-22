/**
 * Resolve a missing ISIN: WKN catalog first, then optional Grok suggest.
 * Yahoo only confirms a Grok ISIN (search by ISIN → listing). Never auto-writes.
 */

import { redactXaiOutbound } from "@/lib/captain/ai/ai-tools-redact-shared";
import "server-only";

import { generateText, Output } from "ai";
import { z } from "zod";
import {
  type AiTaskReservation,
  isXaiConfiguredForUser,
  recordAiChatFailure,
  requireXaiApiKey,
  reserveAiTaskBudget,
  resolveXaiKeySource,
} from "@/lib/captain/ai/ai-assistant";
import { resolveAiTaskModelId } from "@/lib/captain/ai/ai-task-registry";
import { aiTaskMaxOutputTokens } from "@/lib/captain/ai/ai-task-registry-shared";
import {
  buildAiFailureRecord,
  buildAiUsageRecord,
  logAiSoftFailUsage,
} from "@/lib/captain/ai/ai-usage-telemetry";
import { createCaptainXaiProvider } from "@/lib/captain/ai/xai-client";
import {
  buildXaiProviderOptions,
  supportsXaiReasoningEffort,
} from "@/lib/captain/integrations/xai-integration-shared";
import {
  buildIsinSuggestPayload,
  canSuggestInstrumentIsin,
  catalogIsinSuggestResult,
  type IsinSuggestInput,
  type IsinSuggestResult,
  parseGrokIsinSuggest,
} from "@/lib/captain/pricing/instrument-isin-suggest-shared";
import { parsePublishedIsin } from "@/lib/captain/pricing/isin-check-digit-shared";
import { resolveTickerViaYahooSearch } from "@/lib/captain/pricing/yahoo-search-client";
import { logger } from "@/lib/logger";

const TASK = "instrument_isin_suggest" as const;

const grokOutputSchema = z.object({
  isin: z.string().trim().max(12).nullable(),
  wkn: z.string().trim().max(6).nullable().optional(),
  listing: z.string().trim().max(48).nullable().optional(),
  confidence: z.enum(["high", "medium", "low"]),
});

const SYSTEM_PROMPT = `You suggest one equity/ETF ISIN from public identity only.

Rules (strict):
1. Input is company name and/or German WKN and optional exchange listing. No holdings.
2. Return the common stock / ordinary share ISIN (12 characters). Prefer the listing's share class.
3. confidence "high" only when name and WKN (or a well-known name) agree. Use "medium" when reasonably sure. Use "low" or isin=null when unsure.
4. Do not invent a check digit. If you do not know the ISIN, return isin null.
5. Do not return bonds, funds, or a different company.
6. Output structured JSON only.`;

export type SuggestInstrumentIsinOutcome =
  | { ok: true; suggestion: IsinSuggestResult }
  | {
      ok: false;
      reason: "has_isin" | "need_identity" | "none" | "unavailable";
    };

async function confirmIsinViaYahoo(isin: string): Promise<string | null> {
  try {
    const match = await resolveTickerViaYahooSearch(isin, {
      preferEuListing: true,
    });
    return match?.pricingTicker?.trim().toUpperCase() || null;
  } catch {
    return null;
  }
}

type GrokIsinAttempt =
  | { ok: true; suggestion: IsinSuggestResult }
  | { ok: false; reason: "none" | "unavailable" };

async function suggestIsinWithGrok(
  userId: string,
  payload: ReturnType<typeof buildIsinSuggestPayload>,
): Promise<GrokIsinAttempt> {
  if (!(await isXaiConfiguredForUser(userId))) {
    return { ok: false, reason: "unavailable" };
  }
  const reservation = await reserveAiTaskBudget(userId, TASK).catch(() => null);
  if (!reservation) return { ok: false, reason: "unavailable" };
  try {
    return await suggestIsinWithReservation(userId, payload, reservation);
  } finally {
    await reservation.release().catch(() => {});
  }
}

async function suggestIsinWithReservation(
  userId: string,
  payload: ReturnType<typeof buildIsinSuggestPayload>,
  reservation: AiTaskReservation,
): Promise<GrokIsinAttempt> {
  const modelId = await resolveAiTaskModelId(userId, TASK);
  const reasoningEffort = supportsXaiReasoningEffort(modelId)
    ? "low"
    : undefined;
  const keySource = await resolveXaiKeySource(userId);
  const telemetryKeySource =
    keySource === "user" || keySource === "env" ? keySource : undefined;
  const prompt = JSON.stringify(payload);
  const startedAt = Date.now();

  try {
    const apiKey = await requireXaiApiKey(userId);
    const xai = createCaptainXaiProvider(apiKey);
    const providerOptions = buildXaiProviderOptions(modelId, reasoningEffort);
    const result = await generateText({
      model: xai(modelId),
      ...redactXaiOutbound({ system: SYSTEM_PROMPT, prompt }),
      output: Output.object({ schema: grokOutputSchema }),
      maxOutputTokens: aiTaskMaxOutputTokens(TASK),
      providerOptions,
    });
    const parsed = parseGrokIsinSuggest(result.output);
    if (!parsed) {
      await logAiSoftFailUsage(
        userId,
        {
          task: TASK,
          model: modelId,
          startedAt,
          usage: result.usage,
          contextChars: prompt.length,
          keySource: telemetryKeySource,
        },
        "instrument-isin-suggest",
        reservation,
      );
      return { ok: false, reason: "none" };
    }
    await reservation.recordUsage(
      buildAiUsageRecord({
        task: TASK,
        model: modelId,
        startedAt,
        usage: result.usage,
        contextChars: prompt.length,
        keySource: telemetryKeySource,
      }),
    );
    const listing = parsed.listing || (await confirmIsinViaYahoo(parsed.isin));
    return {
      ok: true,
      suggestion:
        listing && listing !== parsed.listing ? { ...parsed, listing } : parsed,
    };
  } catch (err) {
    logger.warn("instrument.isin_suggest_grok_failed", {
      message: err instanceof Error ? err.message : "unknown",
    });
    await recordAiChatFailure(
      userId,
      buildAiFailureRecord({
        task: TASK,
        model: modelId,
        error: err,
        keySource: telemetryKeySource,
      }),
    ).catch(() => {});
    return { ok: false, reason: "none" };
  }
}

export async function suggestInstrumentIsin(
  userId: string,
  input: IsinSuggestInput,
): Promise<SuggestInstrumentIsinOutcome> {
  if (!canSuggestInstrumentIsin(input)) {
    return {
      ok: false,
      reason: parsePublishedIsin(input.currentIsin)
        ? "has_isin"
        : "need_identity",
    };
  }

  const fromCatalog = catalogIsinSuggestResult(input);
  if (fromCatalog) return { ok: true, suggestion: fromCatalog };

  const payload = buildIsinSuggestPayload(input);
  const fromGrok = await suggestIsinWithGrok(userId, payload);
  if (fromGrok.ok) return { ok: true, suggestion: fromGrok.suggestion };
  return { ok: false, reason: fromGrok.reason };
}
