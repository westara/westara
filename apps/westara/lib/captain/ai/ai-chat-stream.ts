import "server-only";

import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  generateText,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import {
  askAnswerFormatRetryNudge,
  buildExplainKpiFallbackAnswer,
  isLowQualityAskAnswer,
} from "@/lib/captain/ai/ai-ask-answer-guard-shared";
import {
  buildAskBufferedAbortSignal,
  isAskBufferedAbortError,
} from "@/lib/captain/ai/ai-ask-buffered-signal-shared";
import { isAskNetWorthMoveQuestion } from "@/lib/captain/ai/ai-ask-fast-path-shared";
import {
  AI_ASK_MAX_TOOL_STEPS,
  AI_ASK_TURN_TASK,
  buildAskWestaraSystemPrompt,
} from "@/lib/captain/ai/ai-ask-system-shared";
import {
  askBooksNotVisibleLine,
  askChatPrepareStep,
  createAskEmptyTextFallbackStream,
} from "@/lib/captain/ai/ai-ask-turn-shared";
import {
  type AiTaskReservation,
  getActiveConversation,
  recordAiChatFailure,
  requireXaiApiKeyForScope,
  reserveAiTaskBudget,
  saveAiConversation,
} from "@/lib/captain/ai/ai-assistant";
import type { AiConversationSummary } from "@/lib/captain/ai/ai-assistant-shared";
import { mapAiChatBootstrapError } from "@/lib/captain/ai/ai-chat-api-errors";
import { askBufferedTurnInterruptedMessage } from "@/lib/captain/ai/ai-chat-buffered-message-shared";
import { AI_CHAT_DEFAULT_MODE } from "@/lib/captain/ai/ai-chat-context-shared";
import {
  latestStoredUserText,
  redactStoredMessagesForModel,
  resolveChatPeriod,
  storedMessagesToUiMessages,
  uiMessagesToStored,
  validateAiChatMessageLimits,
} from "@/lib/captain/ai/ai-chat-messages-shared";
import { trimChatMessagesForModel } from "@/lib/captain/ai/ai-chat-trim-shared";
import {
  AI_GENERATED_HEADER,
  aiGeneratedHeaderValue,
} from "@/lib/captain/ai/ai-generated-marking-shared";
import {
  aiPersonFilterIncludesOtherPeople,
  aiScopeIncludesOtherPeople,
} from "@/lib/captain/ai/ai-key-scope";
import {
  storedThreadScope,
  threadHistoryRequiresHouseholdScope,
} from "@/lib/captain/ai/ai-key-scope-shared";
import { resolveAiScope } from "@/lib/captain/ai/ai-scope";
import {
  type AiScope,
  householdPersonFilterFromAiScope,
  parseAiPersonParam,
} from "@/lib/captain/ai/ai-scope-shared";
import { formatAiStreamError } from "@/lib/captain/ai/ai-stream-error";
import {
  aiTaskMaxOutputTokens,
  resolveAiTaskModel,
} from "@/lib/captain/ai/ai-task-registry";
import {
  buildAskWestaraToolset,
  runMonthWealthAsk,
} from "@/lib/captain/ai/ai-tools";
import {
  type ExplainKpiToolInput,
  runExplainKpiTool,
} from "@/lib/captain/ai/ai-tools-shared";
import {
  buildAiFailureRecord,
  buildAiSoftFailUsageRecord,
  buildAiUsageRecord,
} from "@/lib/captain/ai/ai-usage-telemetry";
import {
  buildAskArt9ModelMaskContext,
  createAskArt9ModelMaskState,
  maskAskPayloadForModel,
  maskContractsAskBlockForModel,
} from "@/lib/captain/ai/ask-art9-category-mask-shared";
import { buildExplainAskContextSystemBlock } from "@/lib/captain/ai/explain-ask-context-prompt-shared";
import { explainKpiReportingCurrency } from "@/lib/captain/ai/explain-kpi-reporting-currency-shared";
import { createCaptainXaiProvider } from "@/lib/captain/ai/xai-client";
import { buildContractsAskSystemBlock } from "@/lib/captain/contracts/contracts-ask";
import { buildXaiProviderOptions } from "@/lib/captain/integrations/xai-integration-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import type { AiChatContextRequestInput } from "@/lib/validations";

export type StartAiChatStreamInput = {
  userId: string;
  messages: UIMessage[];
  context?: AiChatContextRequestInput;
  explainContext?: ExplainKpiToolInput;
  reuseContext: boolean;
  locale: CaptainLocale;
  /** URL chip `?person=` — omitted fails closed to Me. */
  person?: string | null;
  /** Client disconnect; also combined with buffered-turn timeout in Explain first turn. */
  abortSignal?: AbortSignal | null;
};

export type StartAiChatStreamResult =
  | { ok: true; response: Response }
  | { ok: false; response: Response };

/**
 * Capability: resolve key/budget, build system context, stream Grok chat.
 * Vendor construction stays behind createCaptainXaiProvider.
 */
export async function startAiChatStream(
  input: StartAiChatStreamInput,
): Promise<StartAiChatStreamResult> {
  const { userId, messages } = input;

  const limitError = validateAiChatMessageLimits(messages);
  if (limitError) {
    return {
      ok: false,
      response: Response.json(
        { error: limitError.error },
        { status: limitError.status },
      ),
    };
  }

  let prepared: PreparedAiChat;
  let reservation: AiTaskReservation;
  try {
    // Scope before key: the member's own xAI key only ever sees their own data.
    const scope = await resolveAiScope(
      userId,
      input.locale,
      parseAiPersonParam(input.person),
    );
    const existing = await getActiveConversation(userId);
    const householdScope =
      (await threadHistoryRequiresHouseholdScope({
        thread: storedThreadScope(existing?.messages),
        requestHasPriorAssistantTurns: uiMessagesToStored(input.messages).some(
          (m) => m.role === "assistant",
        ),
        actorHasOtherPeople: () =>
          aiPersonFilterIncludesOtherPeople(userId, { kind: "all" }),
      })) ||
      (await aiScopeIncludesOtherPeople({
        actorUserId: userId,
        filterUserIds: scope.filterUserIds,
      }));
    const key = await requireXaiApiKeyForScope(userId, {
      includesOtherMembers: householdScope,
    });
    prepared = {
      apiKey: key.apiKey,
      keySource: key.source,
      scope,
      existing,
      householdScope,
    };
    reservation = await reserveAiTaskBudget(userId, AI_ASK_TURN_TASK);
  } catch (err) {
    return { ok: false, response: mapAiChatBootstrapError(err) };
  }

  try {
    return await streamReservedAiChat(input, prepared, reservation);
  } catch (err) {
    await reservation.release().catch((releaseErr) => {
      console.error("[ai/chat] failed to release reservation", releaseErr);
    });
    throw err;
  }
}

type PreparedAiChat = {
  apiKey: string;
  keySource: "user" | "env";
  scope: AiScope;
  existing: AiConversationSummary | null;
  /** This turn (or an earlier one) included other people's data. */
  householdScope: boolean;
};

function askPrepareStep({ stepNumber }: { stepNumber: number }) {
  return askChatPrepareStep(stepNumber, AI_ASK_MAX_TOOL_STEPS);
}

function streamPreparedAskAnswer(input: {
  messages: UIMessage[];
  answer: string;
  onEnd: () => Promise<void>;
}): Response {
  const messageId = generateId();
  const uiStream = createUIMessageStream({
    originalMessages: input.messages,
    execute: ({ writer }) => {
      writer.write({
        type: "start",
        messageId,
        messageMetadata: { aiGenerated: true },
      });
      writer.write({ type: "text-start", id: messageId });
      writer.write({ type: "text-delta", id: messageId, delta: input.answer });
      writer.write({ type: "text-end", id: messageId });
      writer.write({ type: "finish", finishReason: "stop" });
    },
    onEnd: input.onEnd,
  });
  return createUIMessageStreamResponse({
    headers: { [AI_GENERATED_HEADER]: aiGeneratedHeaderValue(true) },
    stream: uiStream,
  });
}

async function streamNetWorthMove(input: {
  userId: string;
  messages: UIMessage[];
  scope: AiScope;
  householdScope: boolean;
  existingId: string | undefined;
  reservation: AiTaskReservation;
  keySource: "user" | "env";
  period: { year: number; month: number };
}): Promise<StartAiChatStreamResult> {
  const cantSee = askBooksNotVisibleLine(input.scope.locale);
  const startedAt = Date.now();
  let answer = cantSee;
  try {
    const context = await runMonthWealthAsk(input.scope, input.period);
    if (context) {
      const explained = runExplainKpiTool(context);
      if (explained.ok && explained.tool === "explain_kpi") {
        answer = buildExplainKpiFallbackAnswer(
          input.scope.locale,
          explained.output,
          { currency: explainKpiReportingCurrency(context) },
        );
      }
    }
  } catch (err) {
    console.error("[ai/chat] month-wealth fast path failed", err);
    answer = cantSee;
  }
  const bill = answer.trim() !== cantSee;
  const taskModel = bill
    ? await resolveAiTaskModel(input.userId, "chat")
    : null;
  return {
    ok: true,
    response: streamPreparedAskAnswer({
      messages: input.messages,
      answer,
      onEnd: async () => {
        if (bill && taskModel) {
          await input.reservation
            .recordUsage(
              buildAiUsageRecord({
                task: "chat",
                model: taskModel.modelId,
                contextChars: answer.length,
                keySource: input.keySource,
                startedAt,
              }),
            )
            .catch((err) => {
              console.error("[ai/chat] failed to record usage", err);
            });
        } else {
          await input.reservation.release().catch((err) => {
            console.error("[ai/chat] failed to release reservation", err);
          });
        }
        await persistAskTurn(
          input.userId,
          input.messages,
          answer,
          input.householdScope,
          input.existingId,
        );
      },
    }),
  };
}

async function persistAskTurn(
  userId: string,
  messages: UIMessage[],
  text: string,
  householdScope: boolean,
  existingId: string | undefined,
) {
  try {
    const stored = uiMessagesToStored(messages);
    if (text.trim()) {
      stored.push({
        role: "assistant",
        content: text,
        createdAt: new Date().toISOString(),
      });
    }
    await saveAiConversation(
      userId,
      stored.map((message) => ({ ...message, householdScope })),
      existingId,
    );
  } catch (err) {
    console.error("[ai/chat] failed to persist conversation", err);
  }
}

async function streamReservedAiChat(
  input: StartAiChatStreamInput,
  prepared: PreparedAiChat,
  reservation: AiTaskReservation,
): Promise<StartAiChatStreamResult> {
  const { userId, messages, context } = input;
  const { apiKey, scope, existing, householdScope } = prepared;
  const storedPreview = uiMessagesToStored(messages);
  const mode = context?.mode ?? AI_CHAT_DEFAULT_MODE;
  const { year, month } = resolveChatPeriod(context);
  const explainUserTurns = storedPreview.filter(
    (m) => m.role === "user",
  ).length;
  const explainContextForTurn =
    input.explainContext && explainUserTurns === 1
      ? input.explainContext
      : undefined;
  const latestUserMessage = latestStoredUserText(storedPreview);
  if (!explainContextForTurn && isAskNetWorthMoveQuestion(latestUserMessage)) {
    return streamNetWorthMove({
      userId,
      messages,
      scope,
      householdScope,
      existingId: existing?.id,
      reservation,
      keySource: prepared.keySource,
      period: { year, month },
    });
  }
  const modelPreview = redactStoredMessagesForModel(storedPreview);
  const taskModel = await resolveAiTaskModel(userId, "chat");
  const modelId = taskModel.modelId;
  const art9MaskState = createAskArt9ModelMaskState();
  const art9MaskCtx = buildAskArt9ModelMaskContext({
    locale: scope.locale,
    latestUserMessage,
    explainContext: explainContextForTurn,
  });
  let contractsContext =
    mode === "contracts"
      ? await buildContractsAskSystemBlock(
          userId,
          householdPersonFilterFromAiScope(scope),
          year,
          month,
        )
      : "";
  if (contractsContext) {
    contractsContext = maskContractsAskBlockForModel(
      contractsContext,
      art9MaskCtx,
      art9MaskState,
    );
  }
  const explainKpi =
    explainContextForTurn != null
      ? runExplainKpiTool(explainContextForTurn)
      : null;
  const explainContextBlock =
    explainContextForTurn != null
      ? buildExplainAskContextSystemBlock(
          maskAskPayloadForModel(
            explainContextForTurn,
            art9MaskCtx,
            art9MaskState,
          ),
          scope.locale,
          explainKpi?.ok && explainKpi.tool === "explain_kpi"
            ? maskAskPayloadForModel(
                explainKpi.output,
                art9MaskCtx,
                art9MaskState,
              )
            : null,
        )
      : null;
  // A4: slim tool-calling prompt. Do not reuse stuffed snapshot cache.
  const system = buildAskWestaraSystemPrompt({
    locale: scope.locale,
    year,
    month,
    mode,
    filter: scope.filter,
    contractsContext,
    explainContextBlock,
    art9MaskLocale: scope.locale,
  });

  const trimmedMessages = storedMessagesToUiMessages(
    trimChatMessagesForModel(modelPreview),
  );

  const xai = createCaptainXaiProvider(apiKey);
  const startedAt = Date.now();
  const telemetryKeySource = prepared.keySource;
  const usageParams = {
    task: "chat" as const,
    model: modelId,
    contextChars: system.length,
    keySource: telemetryKeySource,
  };

  const providerOptions = buildXaiProviderOptions(
    modelId,
    taskModel.reasoningEffort ?? null,
  );
  const tools = buildAskWestaraToolset(
    scope,
    { year, month },
    latestUserMessage,
    explainContextForTurn,
    art9MaskState,
  );
  const modelMessages = await convertToModelMessages(trimmedMessages);

  const persistAssistantTurn = async (
    text: string,
    options?: { skip?: boolean },
  ) => {
    if (options?.skip) return;
    try {
      const stored = uiMessagesToStored(messages);
      if (text.trim()) {
        stored.push({
          role: "assistant",
          content: text,
          createdAt: new Date().toISOString(),
        });
      }
      const toSave = stored.map((m) => ({ ...m, householdScope }));
      await saveAiConversation(userId, toSave, existing?.id);
    } catch (err) {
      console.error("[ai/chat] failed to persist conversation", err);
    }
  };

  const explainFallbackCurrency = explainKpiReportingCurrency(
    explainContextForTurn,
  );

  if (explainContextForTurn) {
    const abortSignal = buildAskBufferedAbortSignal(input.abortSignal);
    const askBase = {
      model: xai(modelId),
      system,
      messages: modelMessages,
      tools,
      stopWhen: isStepCount(AI_ASK_MAX_TOOL_STEPS),
      prepareStep: askPrepareStep,
      maxOutputTokens: aiTaskMaxOutputTokens("chat"),
      providerOptions,
      abortSignal,
    };
    let bufferedUsageSettled = false;
    let skipBufferedAssistantPersist = false;
    let modelUsage:
      | Awaited<ReturnType<typeof generateText>>["usage"]
      | undefined;
    let answer: string;
    const mergeUsage = (
      left: Awaited<ReturnType<typeof generateText>>["usage"] | undefined,
      right: Awaited<ReturnType<typeof generateText>>["usage"] | undefined,
    ) => {
      if (!left) return right;
      if (!right) return left;
      return {
        ...left,
        ...right,
        inputTokens: (left.inputTokens ?? 0) + (right.inputTokens ?? 0),
        outputTokens: (left.outputTokens ?? 0) + (right.outputTokens ?? 0),
        totalTokens: (left.totalTokens ?? 0) + (right.totalTokens ?? 0),
      };
    };
    try {
      const first = await generateText(askBase);
      modelUsage = first.usage;
      answer = first.text;
      if (isLowQualityAskAnswer(answer)) {
        const retry = await generateText({
          ...askBase,
          messages: [
            ...modelMessages,
            {
              role: "user",
              content: askAnswerFormatRetryNudge(scope.locale),
            },
          ],
        });
        modelUsage = mergeUsage(first.usage, retry.usage);
        answer = retry.text;
      }
      if (
        isLowQualityAskAnswer(answer) &&
        explainKpi?.ok &&
        explainKpi.tool === "explain_kpi"
      ) {
        answer = buildExplainKpiFallbackAnswer(
          scope.locale,
          explainKpi.output,
          { currency: explainFallbackCurrency },
        );
      }
    } catch (err) {
      if (!isAskBufferedAbortError(err)) {
        void recordAiChatFailure(
          userId,
          buildAiFailureRecord({
            task: "chat",
            model: modelId,
            error: err,
            keySource: telemetryKeySource,
          }),
        ).catch((recordErr) => {
          console.error(
            "[ai/chat] failed to record buffered failure",
            recordErr,
          );
        });
        throw err;
      }
      await reservation
        .recordUsage(
          buildAiSoftFailUsageRecord({
            ...usageParams,
            startedAt,
          }),
        )
        .catch((recordErr) => {
          console.error("[ai/chat] failed to settle aborted usage", recordErr);
        });
      bufferedUsageSettled = true;
      answer = askBufferedTurnInterruptedMessage(scope.locale);
      skipBufferedAssistantPersist = true;
      modelUsage = undefined;
    }
    const messageId = generateId();
    const uiStream = createUIMessageStream({
      originalMessages: trimmedMessages,
      execute: ({ writer }) => {
        writer.write({
          type: "start",
          messageId,
          messageMetadata: { aiGenerated: true },
        });
        writer.write({ type: "text-start", id: messageId });
        writer.write({ type: "text-delta", id: messageId, delta: answer });
        writer.write({ type: "text-end", id: messageId });
        writer.write({ type: "finish", finishReason: "stop" });
      },
      onEnd: async () => {
        if (!bufferedUsageSettled) {
          const record = {
            ...usageParams,
            startedAt,
            usage: modelUsage,
          };
          await reservation
            .recordUsage(
              answer.trim()
                ? buildAiUsageRecord(record)
                : buildAiSoftFailUsageRecord(record),
            )
            .catch((err) => {
              console.error("[ai/chat] failed to record usage", err);
            });
        }
        await persistAssistantTurn(answer, {
          skip: skipBufferedAssistantPersist,
        });
      },
    });
    return {
      ok: true,
      response: createUIMessageStreamResponse({
        headers: { [AI_GENERATED_HEADER]: aiGeneratedHeaderValue(true) },
        stream: uiStream,
      }),
    };
  }

  const emptyLine = askBooksNotVisibleLine(scope.locale);
  let turnStopped = false;
  const result = streamText({
    model: xai(modelId),
    system,
    messages: modelMessages,
    tools,
    stopWhen: isStepCount(AI_ASK_MAX_TOOL_STEPS),
    prepareStep: askPrepareStep,
    maxOutputTokens: aiTaskMaxOutputTokens("chat"),
    providerOptions,
    onError: ({ error }) => {
      turnStopped = true;
      console.error("[ai/chat] stream error", error);
      void reservation.release().catch((releaseErr) => {
        console.error("[ai/chat] failed to release reservation", releaseErr);
      });
      void recordAiChatFailure(
        userId,
        buildAiFailureRecord({
          task: "chat",
          model: modelId,
          error,
          keySource: telemetryKeySource,
        }),
      ).catch((recordErr) => {
        console.error("[ai/chat] failed to record failure", recordErr);
      });
    },
    // The reserved charge stands on abort — the model call already ran.
    onAbort: async () => {
      turnStopped = true;
      await reservation
        .recordUsage(
          buildAiSoftFailUsageRecord({
            ...usageParams,
            startedAt,
          }),
        )
        .catch((err) => {
          console.error("[ai/chat] failed to settle aborted usage", err);
        });
    },
    onFinish: async ({ text, usage }) => {
      if (turnStopped) return;
      const trimmed = text.trim();
      if (!trimmed) {
        await reservation.release().catch((err) => {
          console.error("[ai/chat] failed to release reservation", err);
        });
        await persistAssistantTurn(emptyLine);
        return;
      }
      await reservation
        .recordUsage(buildAiUsageRecord({ ...usageParams, startedAt, usage }))
        .catch((err) => {
          console.error("[ai/chat] failed to record usage", err);
        });

      await persistAssistantTurn(trimmed);
    },
  });

  return {
    ok: true,
    response: createUIMessageStreamResponse({
      // AI Act Art. 50(2): machine-readable marking of model text.
      headers: { [AI_GENERATED_HEADER]: aiGeneratedHeaderValue(true) },
      stream: toUIMessageStream({
        stream: result.stream,
        onError: formatAiStreamError,
        messageMetadata: ({ part }) =>
          part.type === "start" ? { aiGenerated: true } : undefined,
      }).pipeThrough(createAskEmptyTextFallbackStream(emptyLine)),
    }),
  };
}
