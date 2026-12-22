/**
 * Choke-point redaction for every xAI request: IBAN (Legal L-66) and
 * key/token shapes (L-110). Runs in the xai-client middleware on the final
 * provider prompt: system, user and assistant text, reasoning, tool-call
 * input and tool-result output.
 * Valid IBANs (country length + mod-97) and near-IBANs (typos, length ±1,
 * ≥70 % digits) become [account]. API keys, PATs, Bearer tokens, JWTs and
 * enc: ciphertext become [secret]. Ids, amounts, ISINs and dates stay intact.
 * Not masked: image and file parts (passed through unchanged). Per-call
 * helpers stay as a second layer.
 */
import type { LanguageModelMiddleware } from "ai";

import { redactIbansForAi } from "@/lib/observability/pii-redact-shared";

/** Provider prompt type as seen by middleware (`ai` does not re-export it). */
type LanguageModelV4Prompt = Parameters<
  NonNullable<LanguageModelMiddleware["transformParams"]>
>[0]["params"]["prompt"];

const REDACTED_ACCOUNT = "[account]";
const REDACTED_SECRET = "[secret]";
const MAX_DEPTH = 12;

/**
 * L-110 shapes. Prefixes are case-sensitive except Bearer.
 * enc: includes ":" so enc:book:v1: and enc:v1: ciphertext matches.
 */
const SECRET_SHAPES: readonly RegExp[] = [
  /\bxai-[A-Za-z0-9_-]{20,}\b/g,
  /\bsk-proj-[A-Za-z0-9_-]{20,}\b/g,
  /\bsk-[A-Za-z0-9_-]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bghp_[A-Za-z0-9]{20,}\b/g,
  /\bgho_[A-Za-z0-9]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bBearer\s+[A-Za-z0-9._+=/-]{20,}/gi,
  /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
  /\benc:[A-Za-z0-9+/=_:-]{16,}\b/g,
];

function redactSecretShapes(text: string): string {
  if (!text) return text;
  let out = text;
  for (const pattern of SECRET_SHAPES) {
    pattern.lastIndex = 0;
    out = out.replace(pattern, REDACTED_SECRET);
  }
  return out;
}

function redactText(text: string): string {
  return redactSecretShapes(redactIbansForAi(text, REDACTED_ACCOUNT));
}

/** Redact string values (never keys) in tool JSON. */
export function redactJsonStrings(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return redactText(value);
  if (depth > MAX_DEPTH) return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactJsonStrings(item, depth + 1));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = redactJsonStrings(item, depth + 1);
    }
    return out;
  }
  return value;
}

type Message = LanguageModelV4Prompt[number];
type Part = Exclude<Message["content"], string>[number];

function redactPart(part: Part): Part {
  switch (part.type) {
    case "text":
    case "reasoning":
      return { ...part, text: redactText(part.text) };
    case "tool-call":
      return { ...part, input: redactJsonStrings(part.input) };
    case "tool-result": {
      const output = part.output;
      switch (output.type) {
        case "text":
        case "error-text":
          return {
            ...part,
            output: { ...output, value: redactText(output.value) },
          };
        case "json":
        case "error-json":
          return {
            ...part,
            output: {
              ...output,
              value: redactJsonStrings(output.value) as typeof output.value,
            },
          };
        case "execution-denied":
          return output.reason === undefined
            ? part
            : {
                ...part,
                output: { ...output, reason: redactText(output.reason) },
              };
        case "content":
          return {
            ...part,
            output: {
              ...output,
              value: output.value.map((item) =>
                item.type === "text"
                  ? { ...item, text: redactText(item.text) }
                  : item,
              ),
            },
          };
        default:
          return part;
      }
    }
    // file / reasoning-file / custom parts (images, PDFs) are NOT masked.
    default:
      return part;
  }
}

export function redactXaiPrompt(
  prompt: LanguageModelV4Prompt,
): LanguageModelV4Prompt {
  return prompt.map((message) => {
    if (message.role === "system") {
      return { ...message, content: redactText(message.content) };
    }
    return {
      ...message,
      content: message.content.map((part) => redactPart(part as Part)),
    } as Message;
  });
}
