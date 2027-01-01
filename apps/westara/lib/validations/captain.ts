import { z } from "zod";
import {
  BANK_CSV_MAX_IMPORT_ROWS,
  BANK_CSV_SLOT_MATCH_TEXT_MAX,
  BUDGET_TRANSACTION_IMPORT_HASH_MAX,
} from "@/lib/captain/ai/bank-csv-shared";
import { BUDGET_RECONCILE_MAX_PAIRS } from "@/lib/captain/budget/budget-reconcile-shared";
import { BUDGET_SPLIT_PARTS_MAX } from "@/lib/captain/budget/budget-split-shared";
import { BUDGET_SUBCATEGORY_ROLLOUT_MODES } from "@/lib/captain/budget/budget-subcategories-shared";
import { CAPTAIN_FOCUS_VALUES } from "@/lib/captain/core/captain-focus-shared";
import { isValidIanaTimezone } from "@/lib/captain/profile/timezone-shared";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";
import {
  art9GuardedCategorySchema,
  art9PatchCategoryRefine,
} from "@/lib/validations/art9-placeholder-write-guard";

export const currencyCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/);

export const supportedCurrencySchema = z.enum([
  "EUR",
  "USD",
  "CAD",
  "GBP",
  "CHF",
  "BTC",
]);

export const ianaTimezoneSchema = z
  .string()
  .trim()
  .max(64)
  .refine((value) => isValidIanaTimezone(value), {
    message: "Use a valid IANA timezone (e.g. Europe/Berlin).",
  });

export const assetClassSchema = z.enum([
  "bitcoin",
  "us_equity",
  "eu_equity",
  "etf",
  "cash",
  "other",
]);

export const captainThemeSchema = z.enum(["dark", "light", "system"]);

export const captainLocaleSchema = z.enum(CAPTAIN_LOCALES);

export const alertTypeSchema = z.enum([
  "price_above",
  "price_below",
  "score_above",
  "score_below",
  "aum_change",
]);

export const createAlertSchema = z
  .object({
    symbol: z.string().max(24).nullable().optional(),
    alertType: alertTypeSchema,
    threshold: z.number().finite(),
  })
  .strict();

export const patchAlertSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const createWatchlistItemSchema = z
  .object({
    symbol: z.string().min(1).max(24),
    assetClass: assetClassSchema,
    notes: z.string().max(200).nullable().optional(),
  })
  .strict();

export const themePatchSchema = z
  .object({
    theme: captainThemeSchema,
  })
  .strict();

export const localePatchSchema = z
  .object({
    locale: captainLocaleSchema,
  })
  .strict();

// Keep in sync with MIN_PASSWORD_LENGTH / MAX_PASSWORD_LENGTH in
// lib/auth/password.ts (not imported here to keep this schema client-safe).
//
// Domain-only + .strict(). Auth routes must parse via parseAuthDomainBody so
// transport keys (turnstileToken) are stripped first — see auth-request-body-shared.
export const registerSchema = z
  .object({
    email: z.string().email(),
    password: z.string().min(10).max(128),
    displayName: z.string().max(80).optional(),
    /** Optional soft intent from sign-up focus chips — shortens onboarding. */
    captainFocus: z.enum(CAPTAIN_FOCUS_VALUES).optional(),
    /** Optional notes (education / news) — never required to create the account. */
    productNotesConsent: z.boolean().optional(),
    /**
     * Ignored. The server stores the catalog sentence for the request locale.
     * Clients may send only `notesConsentTextKey`.
     */
    notesConsentText: z.string().max(2000).optional(),
    notesConsentTextKey: z.string().max(80).optional(),
    /** Optional invitation code from the recommend link. Invalid codes are ignored. */
    invitationCode: z.string().max(16).optional(),
    /** Optional marketing query (`plan`, `source`, `ref`, `code`, `utm_*`) — sanitized on persist. */
    attribution: z
      .object({
        plan: z.string().max(32).optional(),
        source: z.string().max(32).optional(),
        ref: z.string().max(32).optional(),
        code: z.string().max(32).optional(),
        utm_source: z.string().max(64).optional(),
        utm_medium: z.string().max(64).optional(),
        utm_campaign: z.string().max(64).optional(),
        utm_content: z.string().max(64).optional(),
        utm_term: z.string().max(64).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const profilePatchSchema = z
  .object({
    displayName: z.string().trim().min(1).max(80).optional(),
    baseCurrency: supportedCurrencySchema.optional(),
    timezone: ianaTimezoneSchema.optional(),
    theme: captainThemeSchema.optional(),
    captainFocus: z.enum(CAPTAIN_FOCUS_VALUES).optional(),
  })
  .strict();

export const passwordChangeSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(10).max(128),
    confirmPassword: z.string().min(10).max(128),
    totpCode: z.string().min(6).max(40).optional(),
    totpRecovery: z.boolean().optional(),
  })
  .strict();

export const passwordSetSchema = z
  .object({
    newPassword: z.string().min(10).max(128),
    confirmPassword: z.string().min(10).max(128),
    totpCode: z.string().min(6).max(40).optional(),
    totpRecovery: z.boolean().optional(),
  })
  .strict();

export const emailChangeSchema = z
  .object({
    newEmail: z.string().trim().email().max(254),
    /** An account without one needs a recent sign-in instead. */
    currentPassword: z.string().min(1).max(200).optional(),
    totpCode: z.string().min(6).max(40).optional(),
    totpRecovery: z.boolean().optional(),
  })
  .strict();

const yearEndBreakdownField = z
  .number()
  .finite()
  .nonnegative()
  .nullable()
  .optional();

export const yearEndAumPatchSchema = z
  .object({
    year: z.number().int().min(1990).max(2100),
    asOfDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    totalAum: z.number().finite().nonnegative(),
    stocksEur: yearEndBreakdownField,
    btcEur: yearEndBreakdownField,
    cashEur: yearEndBreakdownField,
    taxRefundEur: yearEndBreakdownField,
    btcWeightPct: z.number().finite().min(0).max(100).nullable().optional(),
    notes: z.string().max(500).nullable().optional(),
  })
  .strict();

export type CreateAlertInput = z.infer<typeof createAlertSchema>;
export type CreateWatchlistItemInput = z.infer<
  typeof createWatchlistItemSchema
>;
export type ProfilePatchInput = z.infer<typeof profilePatchSchema>;
export type YearEndAumPatchInput = z.infer<typeof yearEndAumPatchSchema>;

const budgetAmountSchema = z.number().finite().nonnegative();

export const budgetFlowSchema = z.enum(["income", "expense"]);

export const budgetEntryKindSchema = z.enum(["fixed", "variable", "one_time"]);

export const budgetRecurrenceSchema = z.enum([
  "monthly",
  "quarterly",
  "half_yearly",
  "yearly",
]);

/** Preserve explicit null (no rhythm); default omitted fixed rows to monthly. */
function normalizeBudgetFixedRecurrence(
  recurrence: z.infer<typeof budgetRecurrenceSchema> | null | undefined,
): z.infer<typeof budgetRecurrenceSchema> | null {
  if (recurrence === undefined) return "monthly";
  return recurrence;
}

export const budgetEntryCreateSchema = z
  .object({
    year: z.number().int().min(1990).max(2100),
    month: z.number().int().min(1).max(12),
    category: art9GuardedCategorySchema(),
    entryKind: budgetEntryKindSchema.default("variable"),
    flow: budgetFlowSchema.default("expense"),
    recurrence: budgetRecurrenceSchema.nullable().optional(),
    planned: budgetAmountSchema.default(0),
    actual: budgetAmountSchema.default(0),
    notes: z.string().max(500).nullable().optional(),
  })
  .strict()
  .transform((body) => ({
    ...body,
    recurrence:
      body.entryKind === "fixed"
        ? normalizeBudgetFixedRecurrence(body.recurrence)
        : null,
  }));

export const budgetEntryPatchSchema = z
  .object({
    year: z.number().int().min(1990).max(2100).optional(),
    month: z.number().int().min(1).max(12).optional(),
    category: z.string().trim().min(1).max(128).optional(),
    entryKind: budgetEntryKindSchema.optional(),
    flow: budgetFlowSchema.optional(),
    recurrence: budgetRecurrenceSchema.nullable().optional(),
    planned: budgetAmountSchema.optional(),
    actual: budgetAmountSchema.optional(),
    notes: z.string().max(500).nullable().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, {
    message: "At least one field is required",
  })
  .refine(art9PatchCategoryRefine.refine, {
    message: art9PatchCategoryRefine.message,
    path: [...art9PatchCategoryRefine.path],
  })
  .transform((body) => ({
    ...body,
    recurrence:
      body.entryKind === "fixed"
        ? body.recurrence !== undefined
          ? body.recurrence
          : undefined
        : body.entryKind != null
          ? null
          : body.recurrence,
  }));

export type BudgetEntryCreateInput = z.infer<typeof budgetEntryCreateSchema>;
export type BudgetEntryPatchInput = z.infer<typeof budgetEntryPatchSchema>;

export const budgetApplyScopeSchema = z.enum([
  "month",
  "rest_of_year",
  "full_year",
]);

export const budgetEntryApplyScopeSchema = z
  .object({
    year: z.number().int().min(1990).max(2100),
    month: z.number().int().min(1).max(12),
    category: art9GuardedCategorySchema(),
    entryKind: budgetEntryKindSchema,
    flow: budgetFlowSchema.default("expense"),
    recurrence: budgetRecurrenceSchema.nullable().optional(),
    scope: budgetApplyScopeSchema,
    planned: budgetAmountSchema,
    notes: z.string().max(500).nullable().optional(),
    entryId: z.string().uuid().optional(),
  })
  .strict()
  .transform((body) => ({
    ...body,
    recurrence:
      body.entryKind === "fixed"
        ? normalizeBudgetFixedRecurrence(body.recurrence)
        : null,
  }));

export type BudgetEntryApplyScopeInput = z.infer<
  typeof budgetEntryApplyScopeSchema
>;

export const budgetEntryDeleteLineSchema = z
  .object({
    year: z.number().int().min(1990).max(2100),
    category: art9GuardedCategorySchema(),
    flow: budgetFlowSchema.default("expense"),
    entryKind: budgetEntryKindSchema,
    recurrence: budgetRecurrenceSchema.nullable().optional(),
  })
  .strict()
  .transform((body) => ({
    ...body,
    recurrence:
      body.entryKind === "fixed"
        ? normalizeBudgetFixedRecurrence(body.recurrence)
        : null,
  }));

export type BudgetEntryDeleteLineInput = z.infer<
  typeof budgetEntryDeleteLineSchema
>;

export const budgetEntryClearYearSchema = z
  .object({
    year: z.number().int().min(1990).max(2100),
  })
  .strict();

export type BudgetEntryClearYearInput = z.infer<
  typeof budgetEntryClearYearSchema
>;

export const budgetEntryReclassifySchema = z
  .object({
    year: z.number().int().min(1990).max(2100),
    category: art9GuardedCategorySchema(),
    flow: budgetFlowSchema.default("expense"),
    entryKind: budgetEntryKindSchema,
    recurrence: budgetRecurrenceSchema.nullable().optional(),
    newKind: budgetEntryKindSchema,
    newRecurrence: budgetRecurrenceSchema.nullable().optional(),
    scope: budgetApplyScopeSchema,
    month: z.number().int().min(1).max(12).optional(),
  })
  .strict()
  .transform((body) => ({
    ...body,
    recurrence:
      body.entryKind === "fixed"
        ? normalizeBudgetFixedRecurrence(body.recurrence)
        : null,
    newRecurrence:
      body.newKind === "fixed"
        ? normalizeBudgetFixedRecurrence(body.newRecurrence)
        : null,
  }));

export type BudgetEntryReclassifyInput = z.infer<
  typeof budgetEntryReclassifySchema
>;

export const budgetDraftApplyLineSchema = z
  .object({
    entryId: z.string().uuid().nullable().optional(),
    year: z.number().int().min(1990).max(2100),
    month: z.number().int().min(1).max(12),
    category: art9GuardedCategorySchema(),
    flow: budgetFlowSchema,
    entryKind: budgetEntryKindSchema,
    recurrence: budgetRecurrenceSchema.nullable().optional(),
    planned: budgetAmountSchema,
    notes: z.string().max(500).nullable().optional(),
  })
  .strict()
  .transform((body) => ({
    ...body,
    recurrence:
      body.entryKind === "fixed"
        ? normalizeBudgetFixedRecurrence(body.recurrence)
        : null,
  }));

export const budgetDraftApplySchema = z
  .object({
    lines: z.array(budgetDraftApplyLineSchema).min(1).max(500),
  })
  .strict();

export type BudgetDraftApplyLineInput = z.infer<
  typeof budgetDraftApplyLineSchema
>;
export type BudgetDraftApplyInput = z.infer<typeof budgetDraftApplySchema>;

const budgetTransactionAmountSchema = z
  .number()
  .finite()
  .positive()
  .max(99_999_999);

export const budgetTransactionCreateSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
    payee: z.string().trim().max(256).optional(),
    /** Original bank text when a card slip rewrote `payee` to the shop. */
    bankPayee: z.string().trim().max(256).nullable().optional(),
    amount: budgetTransactionAmountSchema,
    flow: budgetFlowSchema.optional(),
    category: art9GuardedCategorySchema(),
    notes: z.string().max(500).nullable().optional(),
    accountId: z.string().uuid(),
    statementId: z.string().uuid().nullable().optional(),
    importHash: z
      .string()
      .trim()
      .max(BUDGET_TRANSACTION_IMPORT_HASH_MAX)
      .nullable()
      .optional(),
    /**
     * Legacy `bankcsv:date|amount|text` for a ref-keyed line.
     * The server may claim one stored row on this account and upgrade it.
     */
    legacyImportHash: z
      .string()
      .trim()
      .max(BUDGET_TRANSACTION_IMPORT_HASH_MAX)
      .nullable()
      .optional(),
    importNote: z.string().max(500).nullable().optional(),
    cleared: z.boolean().optional(),
  })
  .strict();

/** Optional statement envelope on bank import bulk create (Statement check). */
export const accountStatementEnvelopeSchema = z
  .object({
    opening: z.number().finite().nullable(),
    closing: z.number().finite().nullable(),
    currency: z.string().trim().max(3).nullable().optional(),
    periodStart: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    periodEnd: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    iban: z.string().trim().max(34).nullable().optional(),
    multiStatement: z.boolean().optional(),
    source: z.enum(["camt", "csv", "csv_manual", "ais", "manual"]),
    integrityStatus: z.enum(["balanced", "gap", "unknown"]),
    integrityDelta: z.number().finite(),
    signedTxSum: z.number().finite(),
    txCount: z.number().int().min(0).max(50_000),
    fileLabel: z.string().trim().max(200).nullable().optional(),
    accountName: z.string().trim().max(200).nullable().optional(),
    accountId: z.string().uuid().nullable().optional(),
  })
  .strict();

export const budgetTransactionSplitPartSchema = z
  .object({
    amount: budgetTransactionAmountSchema,
    category: art9GuardedCategorySchema(),
    notes: z.string().max(500).nullable().optional(),
  })
  .strict();

export const budgetTransactionSplitSchema = z
  .object({
    parts: z
      .array(budgetTransactionSplitPartSchema)
      .min(1)
      .max(BUDGET_SPLIT_PARTS_MAX),
    remainderCategory: art9GuardedCategorySchema(),
    remainderNotes: z.string().max(500).nullable().optional(),
    /**
     * "replace": parts are the full new split (editor, undo, receipt).
     * "append": parts are added to the existing legs; the old remainder is
     * rebuilt. Omitted on an already split ATM withdrawal means "append", so
     * a sheet that sends only the new lines can never drop earlier ones.
     */
    mode: z.enum(["replace", "append"]).optional(),
  })
  .strict();

export type BudgetTransactionSplitInput = z.infer<
  typeof budgetTransactionSplitSchema
>;

export const budgetReceiptPreviewSchema = z
  .object({
    csvText: z.string().trim().min(1).max(2_000_000),
    identityId: z.string().uuid().optional(),
    year: z.number().int().min(2000).max(2100).optional(),
    month: z.number().int().min(1).max(12).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!value.identityId && value.year == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "year required",
        path: ["year"],
      });
    }
  });

export type BudgetReceiptPreviewInput = z.infer<
  typeof budgetReceiptPreviewSchema
>;

export const budgetReceiptLineSchema = z
  .object({
    orderId: z.string().max(80),
    orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    asin: z.string().max(32),
    title: z.string().max(500),
    quantity: z.number().finite().nonnegative(),
    amount: budgetTransactionAmountSchema,
    status: z.string().max(80),
    sourceHash: z.string().min(1).max(200),
  })
  .strict();

export const budgetReceiptApplySchema = z
  .object({
    identityId: z.string().uuid(),
    kind: z.enum(["split", "recategorize"]),
    parts: z
      .array(budgetTransactionSplitPartSchema)
      .max(BUDGET_SPLIT_PARTS_MAX),
    remainderCategory: art9GuardedCategorySchema(),
    remainderNotes: z.string().max(500).nullable().optional(),
    lines: z.array(budgetReceiptLineSchema).min(1).max(200),
  })
  .strict();

export type BudgetReceiptApplyInput = z.infer<typeof budgetReceiptApplySchema>;

export const budgetReceiptCommitSchema = z
  .object({
    identityId: z.string().uuid(),
    lines: z.array(budgetReceiptLineSchema).min(1).max(200),
  })
  .strict();

export type BudgetReceiptCommitInput = z.infer<
  typeof budgetReceiptCommitSchema
>;

export const budgetTransactionPatchSchema = z
  .object({
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
      .optional(),
    payee: z.string().trim().max(256).optional(),
    amount: budgetTransactionAmountSchema.optional(),
    flow: budgetFlowSchema.optional(),
    category: z.string().trim().min(1).max(128).optional(),
    notes: z.string().max(500).nullable().optional(),
    accountId: z.string().uuid().optional(),
    importNote: z.string().max(500).nullable().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, {
    message: "At least one field is required",
  })
  .refine(art9PatchCategoryRefine.refine, {
    message: art9PatchCategoryRefine.message,
    path: [...art9PatchCategoryRefine.path],
  });

const budgetReconcileAcceptPairSchema = z
  .object({
    keepId: z.string().uuid().optional(),
    dropId: z.string().uuid().optional(),
    importedId: z.string().uuid().optional(),
    manualId: z.string().uuid().optional(),
  })
  .strict()
  .transform((pair, ctx) => {
    const keepId = pair.keepId ?? pair.importedId;
    const dropId = pair.dropId ?? pair.manualId;
    if (!keepId || !dropId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "keepId and dropId are required",
      });
      return z.NEVER;
    }
    return { keepId, dropId };
  });

export const budgetReconcileAcceptSchema = z
  .object({
    pairs: z
      .array(budgetReconcileAcceptPairSchema)
      .min(1)
      .max(BUDGET_RECONCILE_MAX_PAIRS),
  })
  .strict();

/** Undo accept — invert by accept pair id. Not a general PATCH. */
export const budgetReconcileRestoreSchema = z
  .object({
    pairIds: z.array(z.string().uuid()).min(1).max(BUDGET_RECONCILE_MAX_PAIRS),
  })
  .strict();

/**
 * Bulk bank import line. `slotMatchText`: full parsed booking text. The
 * C-1 card slip window matches on it, and the row stores it as its payee.
 */
export const budgetTransactionBulkCreateItemSchema =
  budgetTransactionCreateSchema
    .extend({
      slotMatchText: z
        .string()
        .trim()
        .max(BANK_CSV_SLOT_MATCH_TEXT_MAX)
        .optional(),
    })
    .strict();

export const budgetTransactionBulkCreateSchema = z
  .object({
    // Align with bank import review cap so a full import can save in one POST.
    transactions: z
      .array(budgetTransactionBulkCreateItemSchema)
      .min(1)
      .max(BANK_CSV_MAX_IMPORT_ROWS),
    /** When present, creates account_statements row and links new txs. */
    statement: accountStatementEnvelopeSchema.optional(),
    /**
     * After create, drop prior `bankcsv:` lines in the same months that are
     * not in this payload. Same tenant transaction. Manual / AIS stay.
     */
    replaceFileImport: z.boolean().optional(),
  })
  .strict();

export const budgetTransactionBulkDeleteSchema = z
  .object({
    // Chunked client callers may send up to one import-sized batch.
    ids: z.array(z.string().uuid()).min(1).max(BANK_CSV_MAX_IMPORT_ROWS),
  })
  .strict();

export const budgetTransactionBulkAssignSchema = z
  .object({
    ids: z.array(z.string().uuid()).min(1).max(BANK_CSV_MAX_IMPORT_ROWS),
    accountId: z.string().uuid(),
  })
  .strict();

export type BudgetTransactionCreateInput = z.infer<
  typeof budgetTransactionCreateSchema
>;
export type BudgetTransactionPatchInput = z.infer<
  typeof budgetTransactionPatchSchema
>;
export type BudgetTransactionBulkCreateInput = z.infer<
  typeof budgetTransactionBulkCreateSchema
>;
export type BudgetTransactionBulkDeleteInput = z.infer<
  typeof budgetTransactionBulkDeleteSchema
>;
export type BudgetTransactionBulkAssignInput = z.infer<
  typeof budgetTransactionBulkAssignSchema
>;
export type BudgetReconcileAcceptInput = z.infer<
  typeof budgetReconcileAcceptSchema
>;
export type BudgetReconcileRestoreInput = z.infer<
  typeof budgetReconcileRestoreSchema
>;
export type AccountStatementEnvelopeInput = z.infer<
  typeof accountStatementEnvelopeSchema
>;

export const budgetPlatformOverrideSchema = z
  .object({
    flow: budgetFlowSchema,
    label: z.string().trim().min(1).max(64),
    hidden: z.boolean().optional(),
    defaultKind: budgetEntryKindSchema.optional(),
    defaultRecurrence: budgetRecurrenceSchema.optional(),
    hint: z.string().trim().max(120).optional(),
  })
  .strict();

export const budgetPlatformOverridesPatchSchema = z
  .object({
    overrides: z.array(budgetPlatformOverrideSchema).max(80).optional(),
    subcategoryRollout: z.enum(BUDGET_SUBCATEGORY_ROLLOUT_MODES).optional(),
  })
  .strict()
  .refine(
    (value) => value.overrides != null || value.subcategoryRollout != null,
    { message: "Nothing to save." },
  );

export type BudgetPlatformOverrideInput = z.infer<
  typeof budgetPlatformOverrideSchema
>;
export type BudgetPlatformOverridesPatchInput = z.infer<
  typeof budgetPlatformOverridesPatchSchema
>;

export const aiInsightScopeSchema = z.enum(["budget", "bridge", "fleet"]);

export const aiInsightsRequestSchema = z
  .object({
    scope: aiInsightScopeSchema,
    year: z.number().int().min(1990).max(2100).optional(),
    month: z.number().int().min(1).max(12).optional(),
    forceRefresh: z.boolean().optional(),
    /** Budget Actuals category focus (canonical English label). */
    focusCategory: z.string().trim().min(1).max(80).nullable().optional(),
  })
  .strict()
  .refine(
    (body) => {
      // month requires year; year alone is valid (budget year-All insights)
      if (body.month != null && body.year == null) return false;
      return true;
    },
    { message: "month requires year" },
  )
  .refine(
    (body) => {
      if (body.focusCategory && body.scope !== "budget") return false;
      return true;
    },
    { message: "focusCategory is only valid for budget scope" },
  );

export type AiInsightsRequestInput = z.infer<typeof aiInsightsRequestSchema>;

export const aiChatContextModeSchema = z.enum([
  "equities",
  "budget",
  "bridge",
  "household",
]);

export const aiChatRequestSchema = z
  .object({
    messages: z.array(z.unknown()).optional(),
    context: z.unknown().optional(),
    reuseContext: z.boolean().optional(),
  })
  .strict();

export const aiChatContextRequestSchema = z
  .object({
    mode: aiChatContextModeSchema,
    year: z.number().int().min(1990).max(2100).optional(),
    month: z.number().int().min(1).max(12).optional(),
  })
  .strict()
  .refine(
    (body) => {
      const hasYear = body.year != null;
      const hasMonth = body.month != null;
      return hasYear === hasMonth;
    },
    { message: "year and month must be provided together" },
  );

export type AiChatContextRequestInput = z.infer<
  typeof aiChatContextRequestSchema
>;

export const budgetIntelligenceRequestSchema = z
  .object({
    year: z.number().int().min(1990).max(2100),
    month: z.number().int().min(1).max(12).optional(),
    pastedCsv: z.string().max(32_000).optional(),
    includeScenarios: z.boolean().optional(),
  })
  .strict();

export const stockIntelligenceRequestSchema = z
  .object({
    symbols: z.array(z.string().trim().min(1).max(24)).min(1).max(3),
    includePortfolioContext: z.boolean().optional(),
    useHeavyForTrading: z.boolean().optional(),
    /** full = War Room deep scan; pulse = cheap watchlist stance. */
    mode: z.enum(["full", "pulse"]).optional(),
  })
  .strict();

export type BudgetIntelligenceRequestInput = z.infer<
  typeof budgetIntelligenceRequestSchema
>;
export type StockIntelligenceRequestInput = z.infer<
  typeof stockIntelligenceRequestSchema
>;

const bankCsvTransactionSchema = z.object({
  id: z.string().min(1).max(64),
  date: z.string().max(32),
  description: z.string().max(256),
  hashDescription: z.string().max(256).optional(),
  ref: z.string().trim().max(128).optional(),
  refSource: z.enum(["servicer", "e2e", "ntry"]).optional(),
  occurrence: z.number().int().min(1).max(BANK_CSV_MAX_IMPORT_ROWS).optional(),
  amount: z.number().finite().nonnegative(),
  currency: z.string().max(8).default("EUR"),
  flow: z.enum(["expense", "income"]),
});

export const analyzeCsvRequestSchema = z
  .object({
    year: z.number().int().min(1990).max(2100),
    month: z.number().int().min(1).max(12),
    format: z.enum([
      "revolut",
      "n26",
      "wise",
      "commerzbank",
      "sparkasse",
      "volksbank",
      "dkb",
      "ing",
      "comdirect",
      "deutsche-bank",
      "postbank",
      "generic",
      "camt052",
      "camt053",
    ]),
    transactions: z
      .array(bankCsvTransactionSchema)
      .min(1)
      .max(BANK_CSV_MAX_IMPORT_ROWS),
    customCategories: z
      .array(z.string().trim().min(1).max(80))
      .max(40)
      .optional(),
    deeperAnalysis: z.boolean().optional(),
    /** Auto-matched import account; only chooses the xAI key (P0). */
    importAccountId: z.string().uuid().nullable().optional(),
  })
  .strict();

export type AnalyzeCsvRequestInput = z.infer<typeof analyzeCsvRequestSchema>;

export const budgetTransactionMoveSchema = z
  .object({
    ids: z.array(z.string().uuid()).min(1).max(500),
    accountId: z.string().uuid(),
  })
  .strict();

export const budgetTransactionCategorizeSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            category: art9GuardedCategorySchema(),
          })
          .strict(),
      )
      .min(1)
      .max(500),
  })
  .strict();

export type BudgetTransactionMoveInput = z.infer<
  typeof budgetTransactionMoveSchema
>;
