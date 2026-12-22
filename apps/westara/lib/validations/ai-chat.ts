import { z } from "zod";

import { explainKpiInputSchema } from "@/lib/captain/ai/ai-tools-shared";
import { aiChatContextRequestSchema } from "@/lib/validations/captain";

/**
 * POST /api/ai/chat body — messages are validated structurally here;
 * size limits applied after UIMessage normalization in the chat service.
 */
export const aiChatRequestBodySchema = z.object({
  messages: z.array(z.unknown()).min(1, "messages required"),
  context: z.unknown().optional(),
  explainContext: z.unknown().optional(),
  reuseContext: z.boolean().optional(),
  person: z.string().max(64).optional(),
});

export type AiChatRequestBodyInput = z.infer<typeof aiChatRequestBodySchema>;

export function parseAiChatContextFromBody(
  context: unknown,
): z.infer<typeof aiChatContextRequestSchema> | undefined {
  const parsed = aiChatContextRequestSchema.safeParse(context);
  return parsed.success ? parsed.data : undefined;
}

export function parseExplainAskContextFromBody(
  explainContext: unknown,
): z.infer<typeof explainKpiInputSchema> | undefined {
  const parsed = explainKpiInputSchema.safeParse(explainContext);
  return parsed.success ? parsed.data : undefined;
}
