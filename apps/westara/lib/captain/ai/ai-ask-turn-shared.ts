/** Ask turn shape: a prose step, a visible line when the model is silent, smaller tool JSON. */

import type { CaptainLocale } from "@/lib/i18n/config";
import { productMessagesForLocale } from "@/lib/i18n/product-messages-shared";

export const ASK_TOOL_PAYLOAD_MAX_JSON_CHARS = 6_000;

type AskTextChunk = {
  type: string;
  id?: string;
  delta?: string;
};

/** Last step writes. Earlier steps may call tools. */
export function askChatPrepareStep(
  stepNumber: number,
  maxSteps: number,
): { toolChoice: "none" } | undefined {
  if (stepNumber >= maxSteps - 1) return { toolChoice: "none" };
  return undefined;
}

/** Localized line when the books have no figure for this turn. */
export function askBooksNotVisibleLine(locale: CaptainLocale): string {
  return productMessagesForLocale(locale).aiReadTools.notVisibleYet.trim();
}

/**
 * Insert a text part before `finish` when the model emitted no text.
 * Errors and aborts stay untouched so the panel can show the failure.
 */
export function createAskEmptyTextFallbackStream<T extends AskTextChunk>(
  fallback: string,
  id = "ask-fallback",
): TransformStream<T, T> {
  let seen = "";
  let blocked = false;
  return new TransformStream({
    transform(chunk, controller) {
      if (chunk.type === "text-delta" && typeof chunk.delta === "string") {
        seen += chunk.delta;
      }
      if (chunk.type === "error" || chunk.type === "abort") blocked = true;
      if (
        chunk.type === "finish" &&
        !blocked &&
        !seen.trim() &&
        fallback.trim()
      ) {
        controller.enqueue({ type: "text-start", id } as T);
        controller.enqueue({ type: "text-delta", id, delta: fallback } as T);
        controller.enqueue({ type: "text-end", id } as T);
      }
      controller.enqueue(chunk);
    },
  });
}

function dropLastArrayItem(value: unknown): unknown | undefined {
  if (Array.isArray(value)) {
    if (value.length === 0) return undefined;
    return value.slice(0, -1);
  }
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  let longestKey: string | null = null;
  let longest = 0;
  for (const [key, child] of Object.entries(record)) {
    if (Array.isArray(child) && child.length > longest) {
      longest = child.length;
      longestKey = key;
    }
  }
  if (longestKey) {
    const child = record[longestKey];
    if (!Array.isArray(child) || child.length === 0) return undefined;
    return { ...record, [longestKey]: child.slice(0, -1) };
  }
  for (let i = Object.keys(record).length - 1; i >= 0; i -= 1) {
    const key = Object.keys(record)[i];
    if (!key) continue;
    const shrunk = dropLastArrayItem(record[key]);
    if (shrunk !== undefined) return { ...record, [key]: shrunk };
  }
  return undefined;
}

/** Keep tool JSON under the model budget by dropping array items from the end. */
export function shrinkAskToolPayloadJson(
  value: unknown,
  maxChars = ASK_TOOL_PAYLOAD_MAX_JSON_CHARS,
): string {
  const original = JSON.stringify(value);
  if (original.length <= maxChars) return original;

  let current = value;
  for (let i = 0; i < 80; i += 1) {
    const next = dropLastArrayItem(current);
    if (next === undefined) break;
    current = next;
    const json = JSON.stringify(current);
    if (json.length <= maxChars) {
      if (current && typeof current === "object" && !Array.isArray(current)) {
        const marked = { ...current, truncated: true };
        const markedJson = JSON.stringify(marked);
        if (markedJson.length <= maxChars) return markedJson;
      }
      return json;
    }
  }
  return JSON.stringify({ truncated: true });
}
