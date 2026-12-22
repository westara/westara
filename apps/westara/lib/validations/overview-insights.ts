import { z } from "zod";

import { OVERVIEW_STATE_MAX_IDS } from "@/lib/captain/ai/overview-insights-state-shared";

const scopeKeySchema = z
  .string()
  .regex(/^(me|all|person:[0-9a-f-]{36})$/i, "Invalid scope");

const factIdSchema = z
  .string()
  .regex(/^[a-z_]{3}-[0-9a-f]{8}$/, "Invalid fact id");

/** POST /api/bridge/overview-insights — seen / move / hide (max 3 ids). */
export const overviewInsightStateBodySchema = z
  .object({
    action: z.enum(["seen", "move", "hide"]),
    scopeKey: scopeKeySchema,
    factIds: z.array(factIdSchema).min(1).max(OVERVIEW_STATE_MAX_IDS),
  })
  .strict();

export type OverviewInsightStateBody = z.infer<
  typeof overviewInsightStateBodySchema
>;
