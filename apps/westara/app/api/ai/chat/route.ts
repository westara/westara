import type { UIMessage } from "ai";
import { z } from "zod";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedResponse } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { aiChatJsonError } from "@/lib/captain/ai/ai-chat-api-errors";
import { startAiChatStream } from "@/lib/captain/ai/ai-chat-stream";
import { sovereignAiDisabledChatResponse } from "@/lib/captain/ai/sovereign-ai-guard";
import { isSovereign } from "@/lib/deployment/mode";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { reportException } from "@/lib/observability/report-exception";
import {
  aiChatRequestBodySchema,
  parseAiChatContextFromBody,
  parseExplainAskContextFromBody,
} from "@/lib/validations/ai-chat";

export const maxDuration = 120;

/**
 * POST /api/ai/chat — Transport only.
 * Streaming orchestration lives in lib/captain/ai/ai-chat-stream.ts.
 */
export async function POST(req: Request) {
  const requestId = resolveRequestId(req);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedResponse(requestId);
  if (isSovereign()) return sovereignAiDisabledChatResponse(requestId);

  let body: z.infer<typeof aiChatRequestBodySchema>;
  try {
    body = aiChatRequestBodySchema.parse(await req.json());
  } catch (err) {
    const message =
      err instanceof z.ZodError
        ? (err.issues[0]?.message ?? "Invalid request body")
        : "Invalid request body";
    return aiChatJsonError(message, 400, requestId);
  }

  const messages = body.messages as UIMessage[];
  const locale = await resolveRequestLocale();

  try {
    const result = await startAiChatStream({
      userId,
      messages,
      context: parseAiChatContextFromBody(body.context),
      explainContext: parseExplainAskContextFromBody(body.explainContext),
      reuseContext: body.reuseContext === true,
      locale,
      person: body.person,
      abortSignal: req.signal,
    });
    return result.response;
  } catch (err) {
    reportException(err, {
      requestId,
      route: "ai.chat",
      userId,
      tags: { event: "ai.chat.failed" },
    });
    return aiChatJsonError("AI unavailable", 500, requestId);
  }
}
