/** Browser helper for Ask / Explain thumbs. */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  type AiFeedbackRating,
  type AiFeedbackReasonCategory,
  type AiFeedbackTask,
  aiFeedbackRequestBody,
  hashAiFeedbackFingerprint,
  sanitizeAiFeedbackPayload,
} from "@/lib/captain/ai/ai-answer-feedback-shared";

export async function submitAiAnswerFeedback(input: {
  task: AiFeedbackTask;
  rating: AiFeedbackRating;
  fingerprint: string;
  toolNames?: string[];
  reasonCategory?: AiFeedbackReasonCategory;
}): Promise<boolean> {
  try {
    const payload = sanitizeAiFeedbackPayload({
      task: input.task,
      rating: input.rating,
      fingerprintHash: hashAiFeedbackFingerprint(input.fingerprint),
      toolNames: input.toolNames,
      reasonCategory: input.reasonCategory,
    });
    if (!payload) return false;
    await captainFetchJson("/api/ai/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(aiFeedbackRequestBody(payload)),
    });
    return true;
  } catch {
    return false;
  }
}
