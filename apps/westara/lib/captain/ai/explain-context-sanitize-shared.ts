/** Sanitize Explain → Ask context strings before model or tool use. */

import { z } from "zod";

const EXPLAIN_CONTEXT_STRING_MAX = 80;

/** Bidi overrides, embedding marks, and zero-width space (U+200B–U+200F, U+202A–U+202E, U+2066–U+2069, U+FEFF). */
const EXPLAIN_CONTEXT_BIDI_AND_ZERO_WIDTH_RE =
  /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/gu;

export function stripExplainContextControlChars(value: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: strip C0/C1 control chars from UI context
  return value.replace(/[\u0000-\u001F\u007F-\u009F]/gu, "");
}

export function stripExplainContextBidiAndZeroWidth(value: string): string {
  return value.replace(EXPLAIN_CONTEXT_BIDI_AND_ZERO_WIDTH_RE, "");
}

export function sanitizeExplainContextString(
  value: string,
  max = EXPLAIN_CONTEXT_STRING_MAX,
): string {
  return stripExplainContextBidiAndZeroWidth(
    stripExplainContextControlChars(value.trim()),
  ).slice(0, max);
}

export const explainContextString = z
  .string()
  .transform((value) => sanitizeExplainContextString(value));

export const explainContextStringMin1 = explainContextString.pipe(
  z.string().min(1),
);

export const explainContextStringNullable = explainContextString
  .nullable()
  .optional();

export const explainContextStringArray = z
  .array(explainContextStringMin1)
  .max(8);
