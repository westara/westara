import { z } from "zod";

export const compedPlanGrantSchema = z.object({
  plan: z.enum(["saas_pro", "saas_family"]),
  until: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "until must be YYYY-MM-DD")
    .optional()
    .nullable(),
  note: z.string().max(500).optional().nullable(),
});

export const compedPlanSearchSchema = z.object({
  q: z.string().max(200).optional(),
});

export type CompedPlanGrantInput = z.infer<typeof compedPlanGrantSchema>;
