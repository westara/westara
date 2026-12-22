import { z } from "zod";

import {
  dateParts,
  SAVINGS_GOAL_KINDS,
} from "@/lib/captain/budget/savings-goals-shared";

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => dateParts(value) != null);
const money = z.number().finite().positive().max(1_000_000_000);

export const savingsGoalWriteSchema = z.object({
  name: z.string().trim().min(1).max(80),
  targetAmount: money,
  targetDate: isoDate.nullable().optional(),
  kind: z.enum(SAVINGS_GOAL_KINDS).nullable().optional(),
  accountIds: z.array(z.string().uuid()).min(1).max(12),
});

export type SavingsGoalWriteInput = z.infer<typeof savingsGoalWriteSchema>;
