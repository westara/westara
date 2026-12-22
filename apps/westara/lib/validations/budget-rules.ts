import { z } from "zod";
import {
  BUDGET_RULE_DISPLAY_PAYEE_MAX,
  BUDGET_RULE_REORDER_MAX,
  BUDGET_RULE_SOURCES,
} from "@/lib/captain/budget/budget-rules-shared";
import {
  art9GuardedCategorySchema,
  art9GuardedPayeeContainsSchema,
  art9PatchCategoryRefine,
  art9PatchPayeeContainsRefine,
} from "@/lib/validations/art9-placeholder-write-guard";
import { budgetFlowSchema } from "@/lib/validations/captain";

const budgetRuleSourceSchema = z.enum(BUDGET_RULE_SOURCES);

const budgetRuleAmountBoundSchema = z
  .number()
  .finite()
  .positive()
  .max(99_999_999)
  .nullable()
  .optional();

const budgetRuleDisplayPayeeSchema = z
  .string()
  .max(BUDGET_RULE_DISPLAY_PAYEE_MAX)
  .nullable()
  .optional();

export const budgetRuleOnConflictSchema = z.enum([
  "use_existing",
  "update_existing",
]);

export const budgetRuleCreateSchema = z
  .object({
    payeeContains: art9GuardedPayeeContainsSchema(),
    amountMin: budgetRuleAmountBoundSchema,
    amountMax: budgetRuleAmountBoundSchema,
    displayPayee: budgetRuleDisplayPayeeSchema,
    destinationAccountId: z.string().uuid().nullable().optional(),
    linkedContractId: z.string().uuid().nullable().optional(),
    hostAccountIds: z.array(z.string().uuid()).max(40).optional(),
    category: art9GuardedCategorySchema(),
    flow: budgetFlowSchema.optional(),
    priority: z.number().int().min(1).max(9999).optional(),
    source: budgetRuleSourceSchema.optional(),
    onConflict: budgetRuleOnConflictSchema.optional(),
  })
  .strict();

export const budgetRulePatchSchema = z
  .object({
    payeeContains: z.string().trim().min(2).max(64).optional(),
    amountMin: budgetRuleAmountBoundSchema,
    amountMax: budgetRuleAmountBoundSchema,
    displayPayee: budgetRuleDisplayPayeeSchema,
    destinationAccountId: z.string().uuid().nullable().optional(),
    linkedContractId: z.string().uuid().nullable().optional(),
    hostAccountIds: z.array(z.string().uuid()).max(40).optional(),
    category: z.string().trim().min(1).max(128).optional(),
    flow: budgetFlowSchema.optional(),
    priority: z.number().int().min(1).max(9999).optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, {
    message: "At least one field is required",
  })
  .refine(art9PatchCategoryRefine.refine, {
    message: art9PatchCategoryRefine.message,
    path: [...art9PatchCategoryRefine.path],
  })
  .refine(art9PatchPayeeContainsRefine.refine, {
    message: art9PatchPayeeContainsRefine.message,
    path: [...art9PatchPayeeContainsRefine.path],
  });

export type BudgetRuleCreateInput = z.infer<typeof budgetRuleCreateSchema>;
export type BudgetRulePatchInput = z.infer<typeof budgetRulePatchSchema>;

export const budgetRuleReorderSchema = z
  .object({
    orderedIds: z.array(z.string().uuid()).min(1).max(BUDGET_RULE_REORDER_MAX),
  })
  .strict();

export const budgetRuleTestSchema = z
  .object({
    payeeContains: art9GuardedPayeeContainsSchema(),
    amountMin: budgetRuleAmountBoundSchema,
    amountMax: budgetRuleAmountBoundSchema,
    category: art9GuardedCategorySchema(),
    flow: budgetFlowSchema.optional(),
    limit: z.number().int().min(1).max(50).optional(),
  })
  .strict();

export type BudgetRuleReorderInput = z.infer<typeof budgetRuleReorderSchema>;
export type BudgetRuleTestInput = z.infer<typeof budgetRuleTestSchema>;

const budgetIsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

function refineApplyDateRange(
  value: { fromDate?: string; toDate?: string },
  ctx: z.RefinementCtx,
) {
  if (value.fromDate == null && value.toDate == null) return;
  if (value.fromDate == null || value.toDate == null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "fromDate and toDate must be sent together",
    });
    return;
  }
  if (value.fromDate > value.toDate) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "fromDate must be on or before toDate",
    });
  }
}

/** Optional body for POST /api/budget/rules/[id]/apply */
export const budgetRuleApplySchema = z
  .object({
    transactionIds: z.array(z.string().uuid()).min(1).max(500).optional(),
    fromDate: budgetIsoDateSchema.optional(),
    toDate: budgetIsoDateSchema.optional(),
  })
  .strict()
  .superRefine(refineApplyDateRange);

export type BudgetRuleApplyInput = z.infer<typeof budgetRuleApplySchema>;

/** POST /api/budget/rules/apply-bulk — dry-run plan or apply selected rules/txs */
export const budgetRulesApplyBulkSchema = z
  .object({
    ruleIds: z.array(z.string().uuid()).min(1).max(200).optional(),
    transactionIds: z.array(z.string().uuid()).min(1).max(500).optional(),
    dryRun: z.boolean().optional(),
    /** Preview cap for dry-run payloads (default 100, max 200). */
    limit: z.number().int().min(1).max(200).optional(),
    fromDate: budgetIsoDateSchema.optional(),
    toDate: budgetIsoDateSchema.optional(),
  })
  .strict()
  .superRefine(refineApplyDateRange);

export type BudgetRulesApplyBulkInput = z.infer<
  typeof budgetRulesApplyBulkSchema
>;

/** POST /api/budget/rules/suggest — local Autopilot rule proposals */
export const budgetRulesSuggestSchema = z
  .object({
    source: z.enum(["import_batch", "history"]),
    transactionIds: z.array(z.string().uuid()).min(1).max(2000).optional(),
    /** YYYY-MM period scope for history / match universe */
    yearMonth: z
      .string()
      .regex(/^\d{4}-\d{2}$/)
      .optional(),
  })
  .strict();

export type BudgetRulesSuggestInput = z.infer<typeof budgetRulesSuggestSchema>;

const budgetRuleSuggestionItemSchema = z
  .object({
    action: z.enum(["create", "update", "skip"]),
    payeeContains: art9GuardedPayeeContainsSchema(),
    amountMin: budgetRuleAmountBoundSchema,
    amountMax: budgetRuleAmountBoundSchema,
    category: art9GuardedCategorySchema(),
    flow: budgetFlowSchema,
    priority: z.number().int().min(1).max(9999).optional(),
    rationale: z.string().max(400).optional(),
    matchPreviewCount: z.number().int().min(0).max(100_000).optional(),
    confidence: z.enum(["high", "medium", "low"]).optional(),
    existingRuleId: z.string().uuid().optional(),
    clusterId: z.string().min(1).max(128),
    displayPayee: budgetRuleDisplayPayeeSchema,
    destinationAccountId: z.string().uuid().nullable().optional(),
    hostAccountIds: z.array(z.string().uuid()).max(40).optional(),
  })
  .strict();

/** POST /api/budget/rules/accept-suggestions */
export const budgetRulesAcceptSuggestionsSchema = z
  .object({
    suggestions: z.array(budgetRuleSuggestionItemSchema).min(1).max(30),
    applyToPast: z.boolean().optional(),
    sourceTransactionIds: z
      .array(z.string().uuid())
      .min(1)
      .max(2000)
      .optional(),
  })
  .strict();

export type BudgetRulesAcceptSuggestionsInput = z.infer<
  typeof budgetRulesAcceptSuggestionsSchema
>;

/** POST /api/budget/rules/immer-so/preview */
export const budgetImmerSoPreviewSchema = z
  .object({
    transactionId: z.string().uuid(),
  })
  .strict();

export type BudgetImmerSoPreviewInput = z.infer<
  typeof budgetImmerSoPreviewSchema
>;

/** POST /api/budget/rules/[id]/immer-so */
export const budgetImmerSoApplySchema = z
  .object({
    ownerId: z.string().uuid(),
    apply: z.boolean(),
  })
  .strict();

export type BudgetImmerSoApplyInput = z.infer<typeof budgetImmerSoApplySchema>;

/** POST /api/budget/rules/restore-unused — same row, including created_at. */
export const budgetRuleUnusedRestoreSchema = z
  .object({
    id: z.string().uuid(),
    payeeContains: art9GuardedPayeeContainsSchema(),
    amountMin: budgetRuleAmountBoundSchema,
    amountMax: budgetRuleAmountBoundSchema,
    displayPayee: budgetRuleDisplayPayeeSchema,
    destinationAccountId: z.string().uuid().nullable(),
    linkedContractId: z.string().uuid().nullable(),
    category: art9GuardedCategorySchema(),
    flow: budgetFlowSchema,
    priority: z.number().int().min(1).max(9999),
    source: budgetRuleSourceSchema.nullable(),
    createdAt: z.string().datetime({ offset: true }),
    lastAppliedAt: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();

export type BudgetRuleUnusedRestoreInput = z.infer<
  typeof budgetRuleUnusedRestoreSchema
>;
