/**
 * AI Act Art. 50 marking helpers (client + server safe).
 *
 * - `X-AI-Generated` response header + top-level `aiGenerated` flag on JSON
 *   bodies that carry model text (Art. 50(2) machine-readable marking).
 * - Copy suffix for AI answers and insights the user copies out of the app.
 *
 * Keep the marking minimal: no provider attribute (provider copy is regulated).
 */

export const AI_GENERATED_HEADER = "X-AI-Generated" as const;

/** DOM attribute set on the outermost element that wraps model text. */
export const AI_GENERATED_DATA_ATTR = "data-ai-generated" as const;

/** `true` only when the text came from the model (not a local fallback). */
export function isModelGeneratedSource(
  source: string | null | undefined,
): boolean {
  return typeof source === "string" && source !== "" && source !== "local";
}

export function aiGeneratedHeaderValue(aiGenerated: boolean): "true" | "false" {
  return aiGenerated ? "true" : "false";
}

/** Headers init with `X-AI-Generated` set (merged onto `base` when given). */
export function withAiGeneratedHeader(
  aiGenerated: boolean,
  base?: HeadersInit,
): Headers {
  const headers = new Headers(base);
  headers.set(AI_GENERATED_HEADER, aiGeneratedHeaderValue(aiGenerated));
  return headers;
}

/**
 * Props for the outermost wrapper of a text block: the attribute is present
 * only for model text, absent (not "false") for computed/local output.
 */
export function aiGeneratedDataProps(aiGenerated: boolean): {
  "data-ai-generated"?: "true";
} {
  return aiGenerated ? { "data-ai-generated": "true" } : {};
}

/** Copied AI text ends with one final line, e.g. "— KI-generiert (Westara)". */
export function appendAiCopySuffix(text: string, suffix: string): string {
  const body = text.trimEnd();
  const tail = suffix.trim();
  if (!tail) return body;
  if (!body) return tail;
  if (body.endsWith(tail)) return body;
  return `${body}\n\n${tail}`;
}
