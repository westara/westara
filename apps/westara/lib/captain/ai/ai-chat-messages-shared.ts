import type { UIMessage } from "ai";

import type { AiChatMessage } from "@/lib/captain/ai/ai-assistant-shared";
import {
  AI_MAX_MESSAGE_CHARS,
  AI_MAX_MESSAGES_PER_REQUEST,
  AI_MAX_TOTAL_CHARS,
} from "@/lib/captain/ai/ai-assistant-shared";
import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import type { AiChatContextRequestInput } from "@/lib/validations";

export function latestStoredUserText(
  messages: readonly Pick<AiChatMessage, "role" | "content">[],
): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message?.role === "user" && message.content.trim()) {
      return message.content;
    }
  }
  return "";
}

/** Convert AI SDK UI messages to persisted chat rows. */
export function uiMessagesToStored(messages: UIMessage[]): AiChatMessage[] {
  return messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => {
      const parts = Array.isArray(m.parts) ? m.parts : [];
      const content = parts
        .filter((p): p is { type: "text"; text: string } => p.type === "text")
        .map((p) => p.text)
        .join("");
      return {
        role: m.role as "user" | "assistant",
        content,
        createdAt: new Date().toISOString(),
      };
    })
    .filter((m) => m.content.trim().length > 0);
}

/** Model-bound copy: IBAN-like tokens never reach Grok (persisted rows keep text). */
export function redactStoredMessagesForModel<
  T extends Pick<AiChatMessage, "content">,
>(messages: readonly T[]): T[] {
  return messages.map((m) => ({
    ...m,
    content: redactIbanLikeTokens(m.content),
  }));
}

export function resolveChatPeriod(request?: AiChatContextRequestInput | null): {
  year: number;
  month: number;
} {
  const now = new Date();
  return {
    year: request?.year ?? now.getFullYear(),
    month: request?.month ?? now.getMonth() + 1,
  };
}

export type AiChatMessageLimitError = {
  status: 400;
  error: string;
};

/** Validate message array size / per-message / total char limits. */
export function validateAiChatMessageLimits(
  messages: UIMessage[],
): AiChatMessageLimitError | null {
  if (!Array.isArray(messages) || messages.length === 0) {
    return { status: 400, error: "messages required" };
  }
  if (messages.length > AI_MAX_MESSAGES_PER_REQUEST) {
    return {
      status: 400,
      error: `Too many messages (max ${AI_MAX_MESSAGES_PER_REQUEST})`,
    };
  }

  const storedPreview = uiMessagesToStored(messages);
  if (storedPreview.length === 0) {
    return { status: 400, error: "messages required" };
  }

  let totalChars = 0;
  for (const m of storedPreview) {
    if (m.content.length > AI_MAX_MESSAGE_CHARS) {
      return {
        status: 400,
        error: `Message too long (max ${AI_MAX_MESSAGE_CHARS} characters)`,
      };
    }
    totalChars += m.content.length;
  }
  if (totalChars > AI_MAX_TOTAL_CHARS) {
    return { status: 400, error: "Conversation too large" };
  }
  return null;
}

export function storedMessagesToUiMessages(
  stored: AiChatMessage[],
): UIMessage[] {
  return stored.map((m, index) => ({
    id: `trimmed-${index}`,
    role: m.role,
    parts: [{ type: "text" as const, text: m.content }],
  }));
}
