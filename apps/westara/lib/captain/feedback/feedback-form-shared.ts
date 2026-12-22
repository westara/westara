/**
 * Pure feedback form helpers — dirty rules, topic chips, body counter.
 */

import {
  FEEDBACK_BODY_USER_MAX,
  FEEDBACK_TOPIC_IDS,
  type FeedbackTopicId,
} from "@/lib/captain/feedback/feedback-shared";

/** Primary topic chips (most common). Remainder live under “More…”. */
export const FEEDBACK_TOPIC_CHIPS = [
  "bug",
  "feature",
  "ux",
  "general",
] as const satisfies readonly FeedbackTopicId[];

export type FeedbackTopicChipId = (typeof FEEDBACK_TOPIC_CHIPS)[number];

/** Soft dirty: meaningful message or any attachment (not topic alone). */
export const FEEDBACK_DIRTY_BODY_MIN = 20;

/** Show remaining counter only near the limit. */
export const FEEDBACK_BODY_COUNT_SHOW_AT = FEEDBACK_BODY_USER_MAX - 2_000;

export function isFeedbackTopicChip(
  topic: string,
): topic is FeedbackTopicChipId {
  for (const id of FEEDBACK_TOPIC_CHIPS) {
    if (id === topic) return true;
  }
  return false;
}

export function feedbackMoreTopicIds(): FeedbackTopicId[] {
  const out: FeedbackTopicId[] = [];
  for (const id of FEEDBACK_TOPIC_IDS) {
    if (!isFeedbackTopicChip(id)) {
      out.push(id);
    }
  }
  return out;
}

export function isFeedbackFormDirty(input: {
  body: string;
  hasScreenshot: boolean;
}): boolean {
  if (input.hasScreenshot) return true;
  return input.body.trim().length >= FEEDBACK_DIRTY_BODY_MIN;
}

export function shouldShowFeedbackBodyCount(length: number): boolean {
  return length >= FEEDBACK_BODY_COUNT_SHOW_AT;
}

export function feedbackBodyRemaining(length: number): number {
  return Math.max(0, FEEDBACK_BODY_USER_MAX - length);
}

/** Product Help & Learn — the feedback article, as a quiet alternative to writing a note. */
export const FEEDBACK_HELP_HREF = "/help?item=start-feedback";

/**
 * Hide when already on Help, or during onboarding (Help is gated until complete).
 */
export function shouldShowFeedbackHelpLink(pathname: string): boolean {
  if (pathname === "/help" || pathname.startsWith("/help/")) return false;
  if (pathname === "/onboarding" || pathname.startsWith("/onboarding/")) {
    return false;
  }
  return true;
}
