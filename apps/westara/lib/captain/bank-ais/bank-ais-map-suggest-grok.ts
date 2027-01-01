/**
 * Optional Grok overlay for leftover Zuweisen rows.
 * Sends only product name, kind, last-4, holder + candidate labels. No balances.
 *
 * Legal L-49 exempt: no budget categories, payees, or Art. 9 placeholders in the payload.
 */

import { redactXaiOutbound } from "@/lib/captain/ai/ai-tools-redact-shared";
import "server-only";

import { generateText, Output } from "ai";
import { z } from "zod";
import {
  type AiTaskReservation,
  recordAiChatFailure,
  reserveAiTaskBudget,
  resolveXaiKeyForScope,
} from "@/lib/captain/ai/ai-assistant";
import {
  aiTaskMaxOutputTokens,
  reasoningEffortForTaskModel,
  resolveAiTaskModelId,
} from "@/lib/captain/ai/ai-task-registry";
import {
  buildAiFailureRecord,
  buildAiUsageRecord,
  logAiSoftFailUsage,
} from "@/lib/captain/ai/ai-usage-telemetry";
import { skipAutomaticGrok } from "@/lib/captain/ai/skip-automatic-grok";
import { createCaptainXaiProvider } from "@/lib/captain/ai/xai-client";
import type {
  AisMapGrokSuggestion,
  AisMapSuggestCandidate,
  AisMapSuggestRemote,
} from "@/lib/captain/bank-ais/bank-ais-map-suggest-shared";
import { AIS_MAP_GROK_MAX_REMOTES } from "@/lib/captain/bank-ais/bank-ais-map-suggest-shared";
import { buildXaiProviderOptions } from "@/lib/captain/integrations/xai-integration-shared";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

const TASK = "bank_ais_map_suggest" as const;

const grokOutputSchema = z.object({
  suggestions: z
    .array(
      z.object({
        connectionId: z.string().uuid(),
        accountId: z.string().uuid(),
        confidence: z.enum(["high", "medium", "low"]),
      }),
    )
    .max(AIS_MAP_GROK_MAX_REMOTES),
});

const SYSTEM_PROMPT = `You match leftover bank products to existing Westara cash/depot rows.

Rules (strict):
1. Only suggest a link when the product name, last-4, and holder clearly point at one candidate.
2. Do not link Termineinlage/savings onto a Giro that only shares last-4.
3. Do not invent accounts. accountId must be one of the candidate ids.
4. connectionId must be one of the leftover remote ids.
5. confidence "high" only when name + last-4 (or unique name) agree. Prefer omit over a weak guess.
6. Output structured JSON only.`;

export async function suggestAisMapLinksWithGrok(
  userId: string,
  remotes: readonly AisMapSuggestRemote[],
  candidates: readonly AisMapSuggestCandidate[],
  locale: "en" | "de" = "de",
  options: {
    /**
     * Remotes/candidates can belong to another member (or be joint/partner
     * accounts). Omitted = true (fail closed): own xAI key never used (P0).
     */
    includesOtherMembers?: boolean;
    /** Person chip the remotes were listed under; scopes the opt-out check. */
    personFilter?: HouseholdPersonFilter;
  } = {},
): Promise<AisMapGrokSuggestion[] | null> {
  if (remotes.length === 0 || candidates.length === 0) return null;
  if (
    await skipAutomaticGrok({
      actorUserId: userId,
      includesOtherMembers: options.includesOtherMembers ?? true,
      personFilter: options.personFilter,
    })
  ) {
    return null;
  }
  const keyChoice = await resolveXaiKeyForScope(userId, {
    includesOtherMembers: options.includesOtherMembers ?? true,
  });
  if (keyChoice.kind === "none") return null;
  const reservation = await reserveAiTaskBudget(userId, TASK).catch(() => null);
  if (!reservation) return null;
  try {
    return await suggestWithReservation(
      userId,
      remotes,
      candidates,
      locale,
      reservation,
      keyChoice,
    );
  } finally {
    await reservation.release().catch(() => {});
  }
}

async function suggestWithReservation(
  userId: string,
  remotes: readonly AisMapSuggestRemote[],
  candidates: readonly AisMapSuggestCandidate[],
  locale: "en" | "de",
  reservation: AiTaskReservation,
  key: { kind: "user" | "env"; apiKey: string },
): Promise<AisMapGrokSuggestion[] | null> {
  const modelId = await resolveAiTaskModelId(userId, TASK);
  const reasoningEffort = reasoningEffortForTaskModel(modelId, TASK);
  const telemetryKeySource = key.kind;
  const prompt = [
    `Locale: ${locale}`,
    "Leftover remotes:",
    JSON.stringify(remotes),
    "Candidates:",
    JSON.stringify(candidates),
  ].join("\n");
  const startedAt = Date.now();

  try {
    const xai = createCaptainXaiProvider(key.apiKey);
    const providerOptions = buildXaiProviderOptions(modelId, reasoningEffort);
    const result = await generateText({
      model: xai(modelId),
      ...redactXaiOutbound({ system: SYSTEM_PROMPT, prompt }),
      output: Output.object({ schema: grokOutputSchema }),
      maxOutputTokens: aiTaskMaxOutputTokens(TASK),
      providerOptions,
    });
    const output = result.output;
    if (!output?.suggestions) {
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
        "bank-ais-map-suggest",
        reservation,
      );
      return null;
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
    const remoteIds = new Set(remotes.map((row) => row.id));
    const candidateIds = new Set(candidates.map((row) => row.id));
    const suggestions: AisMapGrokSuggestion[] = [];
    for (const item of output.suggestions) {
      if (!remoteIds.has(item.connectionId)) continue;
      if (!candidateIds.has(item.accountId)) continue;
      suggestions.push({
        connectionId: item.connectionId,
        action: "link",
        accountId: item.accountId,
        confidence: item.confidence,
      });
    }
    return suggestions;
  } catch (err) {
    logger.warn("bank_ais.map_suggest_grok_failed", {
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
    return null;
  }
}
