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
  aiBankAccountIncludesOtherPeople,
  aiPersonFilterIncludesOtherPeople,
} from "@/lib/captain/ai/ai-key-scope";
import {
  aiTaskMaxOutputTokens,
  reasoningEffortForTaskModel,
  resolveAiTaskModelId,
} from "@/lib/captain/ai/ai-task-registry";
import {
  BANK_CSV_GROK_CHUNK_SIZE,
  BANK_CSV_GROK_CHUNK_TIMEOUT_MS,
  BANK_CSV_MAX_GROK_CHUNKS,
} from "@/lib/captain/ai/ai-task-registry-shared";
import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  buildAiFailureRecord,
  buildAiUsageRecord,
  logAiSoftFailUsage,
} from "@/lib/captain/ai/ai-usage-telemetry";
import {
  createArt9XaiOutboundMaskState,
  formatOutboundCategoryListForXai,
  partitionBankCsvTransactionsForXai,
} from "@/lib/captain/ai/art9-xai-outbound-shared";
import {
  alignBankCsvCategoriesByPayee,
  type BankCsvAnalyzeRequest,
  type BankCsvAnalyzeResult,
  type BankStatementCategorizeOutcome,
  bankCsvGrokLeftoverTransactions,
  bankCsvGrokMerchantLabel,
  bankStatementCategorizeSkipReasonFromError,
  buildBankCsvAiCategoryCatalog,
  buildLocalBankCsvAnalysis,
  mergeBankCsvAiLeftoverRows,
  parseBankTransactionPeriod,
  summarizeBankCsvRows,
} from "@/lib/captain/ai/bank-csv-shared";
import { skipAutomaticGrok } from "@/lib/captain/ai/skip-automatic-grok";
import { createCaptainXaiProvider } from "@/lib/captain/ai/xai-client";
import { loadTransferMatchAccountsForActor } from "@/lib/captain/budget/budget-internal-transfer";
import { applyBudgetRulesToBankCsvRows } from "@/lib/captain/budget/budget-rules";
import { buildXaiProviderOptions } from "@/lib/captain/integrations/xai-integration-shared";
import { loadMerchantCategoryLocks } from "@/lib/captain/merchants/merchant-category-lock";
import type { CaptainLocale } from "@/lib/i18n/config";
import { logger } from "@/lib/logger";
import { consumeUserRateLimit } from "@/lib/rate-limit";

const rowSchema = z.object({
  id: z.string(),
  category: z.string().max(80),
  suggestedCategory: z.string().max(80).optional(),
  suggestionDelta: z.number().optional(),
  flags: z
    .array(z.enum(["duplicate", "unusual_amount", "missing_date"]))
    .max(3),
});

/** Categories + flags only. No advice / savings-tip array (A1 / A5). */
const analyzeOutputSchema = z.object({
  headline: z.string().min(1).max(160),
  summaryMarkdown: z.string().min(1).max(4000),
  rows: z.array(rowSchema).min(1).max(200),
});

function transactionPeriodLabel(
  transactions: BankCsvAnalyzeRequest["transactions"],
): string {
  const keys = [
    ...new Set(
      transactions
        .map((tx) => parseBankTransactionPeriod(tx.date))
        .filter((p): p is NonNullable<typeof p> => p != null)
        .map((p) => `${p.year}-${String(p.month).padStart(2, "0")}`),
    ),
  ].sort();
  if (keys.length === 0) return "unknown";
  const first = keys[0]?.replace("-", "/") ?? "unknown";
  if (keys.length === 1) return first;
  const last = keys[keys.length - 1]?.replace("-", "/") ?? first;
  return `${first} – ${last}`;
}

function buildAnalyzePrompt(
  request: BankCsvAnalyzeRequest,
  categories: string[],
  locale: CaptainLocale = "en",
): string {
  const isDe = locale === "de";
  const sample = request.transactions
    .map((t) => {
      const merchant = redactIbanLikeTokens(
        bankCsvGrokMerchantLabel(t.description),
      );
      const description = merchant || "(redacted)";
      return `${t.id}|${t.date}|${description}|${t.amount}|${t.flow}|${t.currency}`;
    })
    .join("\n");
  const sampleHint = sample.includes("(redacted)")
    ? isDe
      ? "Zeilen mit (redacted) haben keinen Händlernamen. Lass sie bei Other."
      : "Rows marked (redacted) have no merchant name. Leave them as Other."
    : "";
  return [
    isDe
      ? "Kategorisiere Bankumsätze für das Captain-Haushaltsbudget (EUR)."
      : "Categorize bank transactions for Captain household budget (EUR).",
    isDe
      ? `Transaktionszeitraum ${transactionPeriodLabel(request.transactions)}. Format: ${request.format}.`
      : `Transaction dates span ${transactionPeriodLabel(request.transactions)}. Format: ${request.format}.`,
    isDe
      ? `Nutze NUR diese Kategorien wenn möglich: ${categories.join(", ")}. Behalte vorhandene Kategorienamen exakt bei.`
      : `Use ONLY these categories when possible: ${categories.join(", ")}. Keep existing category names exactly as given.`,
    "Mapping hints, only when the shop name itself is clear: tegut and Alnatura → Groceries; dm, Rossmann, Douglas, and a hairdresser → Personal Care; a bistro or a named restaurant → Restaurants; toom, Bauhaus, and OBI → Home & Repairs; Shell, Aral, Tamoil, Hessol, and Esso → Transport. Never return Account transfer. SecureGo, SEPA-Überweisung, and the word Kreditkarte are not internal moves. Give every row with the same merchant name the same category. If the line is unclear or the description is (redacted), use Other.",
    "Flag duplicates (same date+amount+merchant), unusual_amount (>€500 expense), missing_date.",
    "For each row return id, category, and flags. Optional suggestedCategory when the local category looks wrong.",
    isDe
      ? "Keine Spar-Tipps, keine Ratschläge — nur Kategorien und Flags."
      : "No savings tips — categories and flags only.",
    request.deeperAnalysis
      ? isDe
        ? "Tiefere Analyse gewünscht — genauer kategorisieren, keine Tipps."
        : "Deeper analysis requested — categorize more carefully, no tips."
      : "",
    sampleHint,
    "Transactions (id|date|description|amount|flow|currency):",
    sample,
  ]
    .filter(Boolean)
    .join("\n\n");
}

async function applyUserBudgetRulesToAnalyzeResult(
  actorUserId: string,
  result: BankCsvAnalyzeResult,
  rulesUserId = actorUserId,
): Promise<BankCsvAnalyzeResult> {
  const ruled = await applyBudgetRulesToBankCsvRows(
    actorUserId,
    result.rows,
    rulesUserId,
  );
  const rows = result.rows.map((row, index) => {
    const match = ruled[index];
    if (!match) return row;
    return {
      ...row,
      category: match.category,
      flow: match.flow,
    };
  });
  const summary = summarizeBankCsvRows(rows);
  return {
    ...result,
    rows,
    ...summary,
  };
}

function withAlignedPayeeCategories(
  result: BankCsvAnalyzeResult,
): BankCsvAnalyzeResult {
  const rows = alignBankCsvCategoriesByPayee(result.rows);
  return { ...result, rows, ...summarizeBankCsvRows(rows) };
}

function chunkTransactions(
  transactions: BankCsvAnalyzeRequest["transactions"],
): BankCsvAnalyzeRequest["transactions"][] {
  const chunks: BankCsvAnalyzeRequest["transactions"][] = [];
  for (let i = 0; i < transactions.length; i += BANK_CSV_GROK_CHUNK_SIZE) {
    chunks.push(transactions.slice(i, i + BANK_CSV_GROK_CHUNK_SIZE));
  }
  return chunks;
}

/**
 * Local heuristics, then payee rules. An unknown line stays Not categorized
 * until the captain confirms a proposal. CSV uploads pass `grokLeftovers`.
 * Live sync does not, so Holen never asks Grok to fill that bucket.
 * Unique local / rule matches are never overwritten. Caps unchanged.
 *
 * `includesOtherMembers` (P0, BYOK own-data only): true when the bookings are
 * not only the actor's own data (another member's connection, or a
 * joint/partner-labelled account). Then the member's own xAI key is never
 * used: platform key, or local result. Defaults to true (fail closed); the
 * actor's own CSV upload passes false.
 */
export async function categorizeBankStatement(
  userId: string,
  request: BankCsvAnalyzeRequest,
  locale: CaptainLocale = "en",
  options?: {
    skipAi?: boolean;
    /** CSV only. Proposals stay unbooked until the captain confirms. */
    grokLeftovers?: boolean;
    includesOtherMembers?: boolean;
    /** Ledger owner whose payee rules win over local and Grok. */
    rulesUserId?: string;
    /**
     * `/api/analyze-csv` only. Meter `analyze_csv` once a model call is real.
     * Deterministic returns (no leftovers, no key, household skip) stay free.
     */
    meterAnalyzeCsv?: boolean;
  },
): Promise<BankStatementCategorizeOutcome> {
  const isDe = locale === "de";
  const rulesUserId = options?.rulesUserId?.trim() || userId;
  const [listedAccounts, merchantCategoryLocks] = await Promise.all([
    request.listedAccounts
      ? Promise.resolve(request.listedAccounts)
      : loadTransferMatchAccountsForActor(userId),
    request.merchantCategoryLocks
      ? Promise.resolve(request.merchantCategoryLocks)
      : loadMerchantCategoryLocks(),
  ]);
  const localBase = withAlignedPayeeCategories(
    await applyUserBudgetRulesToAnalyzeResult(
      userId,
      buildLocalBankCsvAnalysis({
        ...request,
        listedAccounts,
        merchantCategoryLocks,
      }),
      rulesUserId,
    ),
  );

  if (request.transactions.length === 0) {
    return { result: localBase };
  }

  const leftoverTxs = options?.grokLeftovers
    ? bankCsvGrokLeftoverTransactions(localBase.rows, request.transactions)
    : [];
  if (leftoverTxs.length === 0 || options?.skipAi) {
    return { result: localBase };
  }

  // Household switch, own opt-out, and any member in view (shared guard).
  if (
    await skipAutomaticGrok({
      actorUserId: userId,
      includesOtherMembers: options?.includesOtherMembers !== false,
    })
  ) {
    return { result: localBase };
  }

  const keyChoice = await resolveXaiKeyForScope(userId, {
    includesOtherMembers: options?.includesOtherMembers !== false,
  });
  if (keyChoice.kind === "none") {
    return { result: localBase, skipReason: "not_configured" };
  }

  let reservation: AiTaskReservation;
  try {
    reservation = await reserveAiTaskBudget(userId, "bank_csv");
  } catch (err) {
    return {
      result: localBase,
      skipReason: bankStatementCategorizeSkipReasonFromError(err),
    };
  }

  // Spend the meter only after the budget is reserved; a failed reservation
  // must not cost an analyze_csv token. A rate-limit throw frees the hold.
  if (options?.meterAnalyzeCsv) {
    try {
      await consumeUserRateLimit(userId, "analyze_csv");
    } catch (err) {
      await reservation.release().catch((releaseErr) => {
        logger.error("bank_csv.analyze_release_failed", { err: releaseErr });
      });
      throw err;
    }
  }

  try {
    const modelId = await resolveAiTaskModelId(userId, "bank_csv");
    const reasoningEffort = reasoningEffortForTaskModel(modelId, "bank_csv");
    const categories = buildBankCsvAiCategoryCatalog(
      request.customCategories ?? [],
    );
    const art9Outbound = {
      locale,
      mode: "user_ask" as const,
      latestUserMessage: "",
    };
    const outboundCategories = formatOutboundCategoryListForXai(
      categories,
      art9Outbound,
      createArt9XaiOutboundMaskState(),
    );
    const allowedAiCategories = new Set(outboundCategories);
    const { forGrok: grokEligibleLeftovers } =
      partitionBankCsvTransactionsForXai(
        leftoverTxs.map((tx) => ({
          ...tx,
          category: localBase.rows.find((r) => r.id === tx.id)?.category ?? "",
        })),
      );
    const allChunks = chunkTransactions(grokEligibleLeftovers);
    // Cap sequential Grok rounds so large imports cannot hang for minutes.
    const chunks = allChunks.slice(0, BANK_CSV_MAX_GROK_CHUNKS);
    const telemetryKeySource = keyChoice.kind;

    try {
      const xai = createCaptainXaiProvider(keyChoice.apiKey);
      const aiRowsById = new Map<string, z.infer<typeof rowSchema>>();
      let headline = "";
      let summaryMarkdown = "";
      // One reserved charge per import, even when up to
      // BANK_CSV_MAX_GROK_CHUNKS chunks call Grok; later chunk rows bill 0.

      for (let batchIndex = 0; batchIndex < chunks.length; batchIndex++) {
        const chunk = chunks[batchIndex];
        const chunkRequest: BankCsvAnalyzeRequest = {
          ...request,
          transactions: chunk,
        };
        const startedAt = Date.now();
        const prompt = buildAnalyzePrompt(
          chunkRequest,
          outboundCategories,
          locale,
        );

        const providerOptions = buildXaiProviderOptions(
          modelId,
          reasoningEffort,
        );
        let result: Awaited<ReturnType<typeof generateText>>;
        try {
          result = await generateText({
            model: xai(modelId),
            system: isDe
              ? "Du bist der Bankdaten-Analyst von Westara. Ordne Händler Haushaltskategorien zu. Ausgabe als strukturiertes JSON. EUR. Nur Kategorien und Flags. Schreibe headline und summaryMarkdown auf Deutsch."
              : "You are the Westara bank statement analyst. Map merchants to household categories. Output structured JSON. EUR. Categories and flags only. Write headline and summaryMarkdown in English.",
            prompt,
            output: Output.object({ schema: analyzeOutputSchema }),
            maxOutputTokens: aiTaskMaxOutputTokens("bank_csv"),
            abortSignal: AbortSignal.timeout(BANK_CSV_GROK_CHUNK_TIMEOUT_MS),
            maxRetries: 0,
            providerOptions,
          });
        } catch (chunkErr) {
          // Timeout / provider blip: keep any earlier chunks, fill rest from local.
          logger.error("bank_csv.analyze_chunk_failed", {
            batchIndex: batchIndex + 1,
            batchCount: chunks.length,
            err: chunkErr,
          });
          break;
        }

        const output = result.output;
        if (!output?.rows?.length) {
          await logAiSoftFailUsage(
            userId,
            {
              task: "bank_csv",
              model: modelId,
              startedAt,
              usage: result.usage,
              contextChars: prompt.length,
              keySource: telemetryKeySource,
              batchIndex: chunks.length > 1 ? batchIndex + 1 : undefined,
              batchCount: chunks.length > 1 ? chunks.length : undefined,
            },
            "analyze-csv",
            reservation,
          );
          continue;
        }

        if (!headline) {
          headline = output.headline.trim();
          summaryMarkdown = output.summaryMarkdown.trim();
        }

        for (const row of output.rows) {
          aiRowsById.set(row.id, row);
        }

        await reservation.recordUsage(
          buildAiUsageRecord({
            task: "bank_csv",
            model: modelId,
            startedAt,
            usage: result.usage,
            contextChars: prompt.length,
            keySource: telemetryKeySource,
            batchIndex: chunks.length > 1 ? batchIndex + 1 : undefined,
            batchCount: chunks.length > 1 ? chunks.length : undefined,
          }),
        );
      }

      if (aiRowsById.size === 0) {
        return { result: localBase, skipReason: "failed" };
      }

      const mergedRows = alignBankCsvCategoriesByPayee(
        mergeBankCsvAiLeftoverRows(
          localBase.rows,
          [...aiRowsById.values()],
          allowedAiCategories,
        ),
      );
      const summary = summarizeBankCsvRows(mergedRows);

      let summaryMd = summaryMarkdown || localBase.summaryMarkdown;
      if (allChunks.length > BANK_CSV_MAX_GROK_CHUNKS) {
        const capRows = chunks.length * BANK_CSV_GROK_CHUNK_SIZE;
        const capNote = isDe
          ? `\n\n_Hinweis: Grok kategorisierte die ersten ~${capRows} Zeilen; restliche Zeilen nutzen Heuristik + Regeln._`
          : `\n\n_Note: Grok categorized the first ~${capRows} lines; remaining lines use heuristics + rules._`;
        summaryMd = `${summaryMd.trimEnd()}${capNote}`;
      }

      return {
        result: {
          headline: headline || localBase.headline,
          summaryMarkdown: summaryMd,
          format: request.format,
          rows: mergedRows,
          advice: [],
          modelId,
          source: "grok",
          ...summary,
        },
      };
    } catch (err) {
      logger.error("bank_csv.analyze_grok_failed", { err });
      await recordAiChatFailure(
        userId,
        buildAiFailureRecord({
          task: "bank_csv",
          model: modelId,
          error: err,
          keySource: telemetryKeySource,
        }),
      ).catch((recordErr) => {
        logger.error("bank_csv.analyze_failure_record_failed", {
          err: recordErr,
        });
      });
      return { result: localBase, skipReason: "failed" };
    }
  } finally {
    await reservation.release().catch((err) => {
      logger.error("bank_csv.analyze_release_failed", { err });
    });
  }
}

export async function analyzeBankCsv(
  userId: string,
  request: BankCsvAnalyzeRequest,
  locale: CaptainLocale = "en",
): Promise<BankStatementCategorizeOutcome> {
  // P0: same rule as bank sync. Own key only for the uploader's own account
  // labelled mine/unassigned; another member's, joint/partner or unknown
  // account → platform key or local categorisation. No file-matched account:
  // own only while the uploader has no other household members and no
  // joint/partner accounts (Solo); lookup error → others.
  const { importAccountId, ...analyzeRequest } = request;
  const includesOtherMembers = importAccountId
    ? await aiBankAccountIncludesOtherPeople({
        actorUserId: userId,
        dataUserId: userId,
        hostAccountId: importAccountId,
      })
    : await aiPersonFilterIncludesOtherPeople(userId, { kind: "all" });
  const outcome = await categorizeBankStatement(
    userId,
    analyzeRequest,
    locale,
    { includesOtherMembers, grokLeftovers: true, meterAnalyzeCsv: true },
  );
  return {
    ...outcome,
    result: await applyUserBudgetRulesToAnalyzeResult(userId, outcome.result),
  };
}
