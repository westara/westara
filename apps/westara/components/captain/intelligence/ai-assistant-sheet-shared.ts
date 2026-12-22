import type { UIMessage } from "ai";

import { askToolCallsFromParts } from "@/lib/captain/ai/ai-ask-steps-shared";
import {
  classifyAiClientError,
  isAiTransportErrorText,
} from "@/lib/captain/ai/ai-client-error-shared";
import type { XaiErrorKind } from "@/lib/captain/integrations/xai-integration-shared";
import { householdGivenName } from "@/lib/household/household-shared";

export function messageText(message: UIMessage): string {
  return message.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("");
}

export function latestUserMessageText(messages: readonly UIMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message?.role === "user") return messageText(message);
  }
  return "";
}

export function resolveTransportErrorKind(
  messages: UIMessage[],
): XaiErrorKind | null {
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    const text = messageText(message);
    if (!isAiTransportErrorText(text)) continue;
    return classifyAiClientError(text);
  }
  return null;
}

export function toolNamesFromMessage(message: UIMessage): string[] {
  return askToolCallsFromParts(message.parts).map((call) => call.name);
}

/** First name for the greeting; never an e-mail address. */
export function greetingName(
  captainName: string | null | undefined,
): string | null {
  const raw = captainName?.trim() ?? "";
  if (!raw || raw.includes("@")) return null;
  return householdGivenName(raw) || null;
}

export function currentMonthLabel(locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      month: "long",
      timeZone: "Europe/Berlin",
    }).format(new Date());
  } catch {
    return "";
  }
}
