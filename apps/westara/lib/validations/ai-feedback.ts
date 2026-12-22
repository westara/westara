import { z } from "zod";

import {
  AI_FEEDBACK_RATINGS,
  AI_FEEDBACK_REASON_CATEGORIES,
  AI_FEEDBACK_TASKS,
} from "@/lib/captain/ai/ai-answer-feedback-shared";

export const aiAnswerFeedbackBodySchema = z.object({
  task: z.enum(AI_FEEDBACK_TASKS),
  rating: z.enum(AI_FEEDBACK_RATINGS),
  fingerprintHash: z.string().min(8).max(32),
  toolNames: z.array(z.string()).max(8).nullish(),
  /**
   * `.optional()` rejects JSON null. Open clients stringify the sanitizer
   * record, which sets reasonCategory to null when no chip was chosen.
   */
  reasonCategory: z.enum(AI_FEEDBACK_REASON_CATEGORIES).nullish(),
});
