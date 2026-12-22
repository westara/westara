/**
 * Map Zod / image errors to stable i18n keys under `feedback.errors.*`.
 */

import type { ZodError } from "zod";

import type { FeedbackImageErrorCode } from "@/lib/captain/feedback/feedback-image-shared";

/** Stable codes used in Zod messages and UI mapping. */
export const FEEDBACK_FIELD_ERROR_CODES = {
  TOPIC_REQUIRED: "TOPIC_REQUIRED",
  BODY_REQUIRED: "BODY_REQUIRED",
  BODY_TOO_LONG: "BODY_TOO_LONG",
  SENTIMENT_REQUIRED: "SENTIMENT_REQUIRED",
  SCREENSHOT_TOO_LARGE: "SCREENSHOT_TOO_LARGE",
  INVALID: "INVALID",
} as const;

export type FeedbackFieldErrorCode =
  (typeof FEEDBACK_FIELD_ERROR_CODES)[keyof typeof FEEDBACK_FIELD_ERROR_CODES];

/** i18n key suffix under `feedback.errors` */
export type FeedbackErrorI18nKey =
  | "topicRequired"
  | "bodyRequired"
  | "bodyTooLong"
  | "sentimentRequired"
  | "screenshotTooLarge"
  | "invalid"
  | "imageInvalidType"
  | "imageTooLarge"
  | "imageReadFailed"
  | "imageCompressFailed"
  | "imageEmpty";

const CODE_TO_I18N: Record<FeedbackFieldErrorCode, FeedbackErrorI18nKey> = {
  TOPIC_REQUIRED: "topicRequired",
  BODY_REQUIRED: "bodyRequired",
  BODY_TOO_LONG: "bodyTooLong",
  SENTIMENT_REQUIRED: "sentimentRequired",
  SCREENSHOT_TOO_LARGE: "screenshotTooLarge",
  INVALID: "invalid",
};

const IMAGE_CODE_TO_I18N: Record<FeedbackImageErrorCode, FeedbackErrorI18nKey> =
  {
    INVALID_TYPE: "imageInvalidType",
    TOO_LARGE: "imageTooLarge",
    READ_FAILED: "imageReadFailed",
    COMPRESS_FAILED: "imageCompressFailed",
    EMPTY: "imageEmpty",
  };

export function feedbackFieldErrorI18nKey(code: string): FeedbackErrorI18nKey {
  if (code in CODE_TO_I18N) {
    return CODE_TO_I18N[code as FeedbackFieldErrorCode];
  }
  // Legacy Zod English messages → keys
  const lower = code.toLowerCase();
  if (lower.includes("topic") || lower.includes("select a topic")) {
    return "topicRequired";
  }
  if (lower.includes("body required") || lower === "required") {
    return "bodyRequired";
  }
  if (lower.includes("too large") || lower.includes("max")) {
    return "screenshotTooLarge";
  }
  return "invalid";
}

export function feedbackImageErrorI18nKey(
  code: FeedbackImageErrorCode,
): FeedbackErrorI18nKey {
  return IMAGE_CODE_TO_I18N[code];
}

/**
 * Build field → i18n key map from a Zod failure (first issue per path).
 */
export function mapFeedbackZodErrors(
  error: ZodError,
): Record<string, FeedbackErrorI18nKey> {
  const next: Record<string, FeedbackErrorI18nKey> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key !== "string" || next[key]) continue;
    next[key] = feedbackFieldErrorI18nKey(issue.message);
  }
  return next;
}
