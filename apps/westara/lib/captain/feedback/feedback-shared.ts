import { z } from "zod";

import { sanitizeFeedbackPagePath } from "@/lib/captain/feedback/feedback-page-path-shared";

/** Topic keys must match `user_feedback.topic` CHECK in `0046_user_feedback.sql`. */
export const FEEDBACK_TOPIC_IDS = [
  "general",
  "bug",
  "feature",
  "ux",
  "budget",
  "fleet",
  "import",
  "ai",
  "other",
] as const;

export type FeedbackTopicId = (typeof FEEDBACK_TOPIC_IDS)[number];

/** Sentiment values must match `user_feedback.sentiment` CHECK (emoji literals). */
export const FEEDBACK_SENTIMENTS = ["😊", "🙂", "😐", "🙁", "😢"] as const;

export type FeedbackSentiment = (typeof FEEDBACK_SENTIMENTS)[number];

/** Happy face — preselected in the sheet; submit fallback if the user clears it. */
export const FEEDBACK_SENTIMENT_DEFAULT: FeedbackSentiment =
  FEEDBACK_SENTIMENTS[0];

/** ~2.2 MB PNG as base64 — keeps optional screenshots bounded in Postgres. */
export const FEEDBACK_SCREENSHOT_BASE64_MAX = 3_000_000;

const sentimentEnum = z.enum(FEEDBACK_SENTIMENTS);

const emptyStringToNull = (val: unknown) => (val === "" ? null : val);

function isFeedbackTopicId(value: string): boolean {
  for (const id of FEEDBACK_TOPIC_IDS) {
    if (id === value) {
      return true;
    }
  }
  return false;
}

/**
 * User-typed note max (textarea). Composed body may append support-ref / page
 * lines — schema allows small headroom so error-path submit never false-rejects.
 */
export const FEEDBACK_BODY_USER_MAX = 20_000;
/** Extra room for `Support reference` + `Page` header lines. */
export const FEEDBACK_BODY_META_HEADROOM = 512;
/** Stored body max (user + optional error-path meta). */
export const FEEDBACK_BODY_MAX =
  FEEDBACK_BODY_USER_MAX + FEEDBACK_BODY_META_HEADROOM;

/**
 * Only JSON `true` asks for a reply. Missing, false, and garbage store as false.
 * LEGAL-REVIEW-PENDING — Legal is reviewing reply-wish storage.
 */
export function coerceFeedbackReplyRequested(value: unknown): boolean {
  return value === true;
}

export function coerceFeedbackSubmitInput(input: unknown): unknown {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return input;
  }
  const record = { ...(input as Record<string, unknown>) };
  record.reply_requested = coerceFeedbackReplyRequested(record.reply_requested);
  return record;
}

const feedbackSubmitObjectSchema = z
  .object({
    topic: z
      .string()
      .trim()
      .refine((v) => isFeedbackTopicId(v), { message: "TOPIC_REQUIRED" }),
    body: z
      .string()
      .trim()
      .min(1, "BODY_REQUIRED")
      .max(FEEDBACK_BODY_MAX, "BODY_TOO_LONG"),
    sentiment: sentimentEnum,
    page_url: z.preprocess((val) => {
      const nulled = emptyStringToNull(val);
      if (typeof nulled !== "string") return nulled;
      return sanitizeFeedbackPagePath(nulled);
    }, z.string().trim().max(2048).nullable().optional()),
    screenshot_data: z.preprocess(
      emptyStringToNull,
      z
        .string()
        .trim()
        .max(FEEDBACK_SCREENSHOT_BASE64_MAX, "SCREENSHOT_TOO_LARGE")
        .nullable()
        .optional(),
    ),
    reply_requested: z.boolean(),
  })
  .strict();

export const feedbackSubmitSchema = z.preprocess(
  coerceFeedbackSubmitInput,
  feedbackSubmitObjectSchema,
);

export type FeedbackSubmitInput = z.infer<typeof feedbackSubmitSchema>;
