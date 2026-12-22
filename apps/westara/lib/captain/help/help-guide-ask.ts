/**
 * Help & Learn “ask this guide”.
 * Sends the question and the matched public guides only. No book tools, no chat credit.
 */

import "server-only";

import helpDa from "@captain/marketing-shared/content/help-da.json";
import helpDe from "@captain/marketing-shared/content/help-de.json";
import helpEl from "@captain/marketing-shared/content/help-el.json";
import helpEn from "@captain/marketing-shared/content/help-en.json";
import helpEs from "@captain/marketing-shared/content/help-es.json";
import helpFr from "@captain/marketing-shared/content/help-fr.json";
import helpIt from "@captain/marketing-shared/content/help-it.json";
import helpNl from "@captain/marketing-shared/content/help-nl.json";
import helpPl from "@captain/marketing-shared/content/help-pl.json";
import helpPt from "@captain/marketing-shared/content/help-pt.json";
import helpRu from "@captain/marketing-shared/content/help-ru.json";
import { generateText } from "ai";
import {
  recordAiChatFailure,
  recordAiChatUsage,
  requireXaiApiKey,
  resolveXaiKeySource,
  resolveXaiModelId,
} from "@/lib/captain/ai/ai-assistant";
import { captainLocaleForAi } from "@/lib/captain/ai/ai-response-locale-shared";
import { redactXaiOutbound } from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  buildAiFailureRecord,
  buildAiUsageRecord,
} from "@/lib/captain/ai/ai-usage-telemetry";
import { createCaptainXaiProvider } from "@/lib/captain/ai/xai-client";
import {
  buildHelpFaqSections,
  type HelpContentPayload,
  PRODUCT_HELP_SURFACE,
} from "@/lib/captain/core/help-faq-loader";
import {
  answerHelpGuideQuestion,
  type HelpGuideArticle,
  type HelpGuideAskResult,
} from "@/lib/captain/help/help-guide-ask-shared";
import { buildXaiProviderOptions } from "@/lib/captain/integrations/xai-integration-shared";
import { getDeploymentMode } from "@/lib/deployment/mode";
import type { CaptainLocale } from "@/lib/i18n/config";
import { logger } from "@/lib/logger";
import { consumeUserRateLimit } from "@/lib/rate-limit";

const HELP_BY_LOCALE: Record<CaptainLocale, HelpContentPayload> = {
  da: helpDa as HelpContentPayload,
  de: helpDe as HelpContentPayload,
  el: helpEl as HelpContentPayload,
  en: helpEn as HelpContentPayload,
  es: helpEs as HelpContentPayload,
  fr: helpFr as HelpContentPayload,
  it: helpIt as HelpContentPayload,
  nl: helpNl as HelpContentPayload,
  pl: helpPl as HelpContentPayload,
  pt: helpPt as HelpContentPayload,
  ru: helpRu as HelpContentPayload,
};

export function helpGuideArticlesForLocale(
  locale: CaptainLocale,
): HelpGuideArticle[] {
  const productMode =
    getDeploymentMode() === "sovereign" ? "sovereign" : "saas";
  const sections = buildHelpFaqSections(
    HELP_BY_LOCALE[locale],
    PRODUCT_HELP_SURFACE,
    "all",
    productMode,
    false,
  );
  return sections.flatMap((section) =>
    section.items.map((item) => ({
      id: item.id,
      question: item.question,
      answer: item.answer,
      keywords: [item.keywords, section.title].filter(Boolean).join(" "),
    })),
  );
}

async function completeHelpGuideWithXai(
  userId: string,
  prompt: { system: string; prompt: string },
): Promise<string | null> {
  const keySource = await resolveXaiKeySource(userId);
  if (keySource === "none") return null;
  await consumeUserRateLimit(userId, "help_guide_ask");
  const startedAt = Date.now();
  let modelId = "unknown";
  try {
    const apiKey = await requireXaiApiKey(userId);
    modelId = await resolveXaiModelId(userId);
    const xai = createCaptainXaiProvider(apiKey);
    const providerOptions = buildXaiProviderOptions(modelId);
    const result = await generateText({
      model: xai(modelId),
      ...redactXaiOutbound({ system: prompt.system, prompt: prompt.prompt }),
      maxOutputTokens: 500,
      maxRetries: 0,
      providerOptions,
    });
    await recordAiChatUsage(
      userId,
      buildAiUsageRecord({
        task: "help_guide_ask",
        model: modelId,
        startedAt,
        usage: result.usage,
        contextChars: prompt.system.length + prompt.prompt.length,
        keySource,
        billed: false,
      }),
    ).catch((err) => {
      logger.warn("help.guide_ask.usage_failed", {
        userId,
        name: err instanceof Error ? err.name : "Error",
      });
    });
    return result.text;
  } catch (err) {
    logger.warn("help.guide_ask.model_failed", {
      userId,
      name: err instanceof Error ? err.name : "Error",
    });
    await recordAiChatFailure(
      userId,
      buildAiFailureRecord({
        task: "help_guide_ask",
        model: modelId,
        error: err,
        keySource,
      }),
    ).catch(() => undefined);
    return null;
  }
}

export async function askHelpGuide(input: {
  userId: string;
  locale: string;
  question: string;
}): Promise<HelpGuideAskResult> {
  const locale = captainLocaleForAi(input.locale);
  return answerHelpGuideQuestion({
    question: input.question,
    articles: helpGuideArticlesForLocale(locale),
    locale,
    complete: (prompt) => completeHelpGuideWithXai(input.userId, prompt),
  });
}
