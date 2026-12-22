import { z } from "zod";
import { art9GuardedCustomLabelSchema } from "@/lib/validations/art9-placeholder-write-guard";
import {
  budgetEntryKindSchema,
  budgetFlowSchema,
  budgetRecurrenceSchema,
} from "@/lib/validations/captain";

export const budgetCustomCategorySchema = z
  .object({
    label: art9GuardedCustomLabelSchema(),
    flow: budgetFlowSchema,
    defaultKind: budgetEntryKindSchema,
    defaultRecurrence: budgetRecurrenceSchema,
  })
  .strict();

const budgetCustomCategoryIdentitySchema = z
  .object({
    label: art9GuardedCustomLabelSchema(),
    flow: budgetFlowSchema,
  })
  .strict();

export const budgetCustomCategoriesPatchSchema = z
  .object({
    categories: z.array(budgetCustomCategorySchema).max(40),
    rename: z
      .object({
        from: budgetCustomCategoryIdentitySchema,
        to: budgetCustomCategoryIdentitySchema,
      })
      .strict()
      .optional(),
  })
  .strict();

export type BudgetCustomCategoryInput = z.infer<
  typeof budgetCustomCategorySchema
>;
export type BudgetCustomCategoriesPatchInput = z.infer<
  typeof budgetCustomCategoriesPatchSchema
>;
