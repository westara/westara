import { z } from "zod";

import {
  FEEDBACK_SENTIMENTS,
  FEEDBACK_TOPIC_IDS,
} from "@/lib/captain/feedback/feedback-shared";
import { OPS_FEEDBACK_STATUSES } from "@/lib/ops/feedback-inbox-shared";
import { FEEDBACK_REPLY_BODY_MAX } from "@/lib/ops/feedback-ops-care-shared";
import {
  OPS_FEEDBACK_PLAN_FILTERS,
  OPS_FEEDBACK_REPLY_STATUSES,
} from "@/lib/ops/feedback-reply-queue-shared";

/** Empty `q` = recent households browse (ops Tenants page default). */
export const opsTenantSearchSchema = z.object({
  q: z.string().max(200).default(""),
});

/** Super_admin permanent tenant wipe — typed email + DELETE phrase. */
export const opsTenantDeleteSchema = z
  .object({
    confirmEmail: z.string().trim().min(3).max(320),
    confirmPhrase: z.string().trim().min(1).max(40),
    /** When true, also permanently delete the owner user account (if safe). */
    deleteOwnerAccount: z.boolean().default(true),
  })
  .strict();

export const opsOwnerAccountDeleteSchema = z
  .object({
    confirmEmail: z.string().trim().min(3).max(320),
    confirmPhrase: z.string().trim().min(1).max(40),
  })
  .strict();

export const opsAuditActionCategorySchema = z.enum([
  "staff",
  "mfa",
  "tenant",
  "billing",
  "platform",
  "data",
  "cron",
]);

export const opsAuditSearchSchema = z.object({
  action: z.string().max(64).optional(),
  actionCategory: opsAuditActionCategorySchema.optional(),
  actorEmail: z.string().max(200).optional(),
  actorUserId: z.string().uuid().optional(),
  entityId: z.string().uuid().optional(),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const opsAuditExportSchema = z.object({
  actionPrefix: z.enum(["ops", "cron", "all"]).optional(),
  action: z.string().max(64).optional(),
  actorEmail: z.string().max(200).optional(),
  actorUserId: z.string().uuid().optional(),
  entityId: z.string().uuid().optional(),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(20_000).optional(),
});

const staffRoleSchema = z.enum([
  "support",
  "billing",
  "platform",
  "super_admin",
]);

export const opsStaffGrantSchema = z.object({
  emailOrUserId: z.string().min(1).max(320),
  role: staffRoleSchema,
  note: z.string().max(500).optional(),
});

export const opsTestCaptainProvisionSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(10).max(128),
  plan: z.enum(["saas_pro", "saas_family"]),
  displayName: z.string().trim().min(1).max(80).optional(),
  householdName: z.string().trim().min(1).max(120).optional(),
  until: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "until must be YYYY-MM-DD")
    .optional()
    .nullable(),
  note: z.string().max(500).optional().nullable(),
  skipOnboarding: z.boolean().optional(),
});

export const opsStaffUpdateSchema = z.object({
  role: staffRoleSchema.optional(),
  note: z.string().max(500).nullable().optional(),
});

export const opsMfaCodeSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
});

export const opsMfaRecoveryCodeSchema = z.object({
  code: z.string().min(8).max(40),
});

export const opsFeedbackSearchSchema = z.object({
  q: z.string().max(200).optional(),
  status: z.enum(OPS_FEEDBACK_STATUSES).optional(),
  topic: z.enum(FEEDBACK_TOPIC_IDS).optional(),
  sentiment: z.enum(FEEDBACK_SENTIMENTS).optional(),
  negativeOnly: z
    .enum(["0", "1", "true", "false"])
    .optional()
    .transform((value) => value === "1" || value === "true"),
  hasScreenshot: z
    .enum(["0", "1", "true", "false"])
    .optional()
    .transform((value) => value === "1" || value === "true"),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  replyWish: z.enum(["yes", "no"]).optional(),
  replyStatus: z.enum(OPS_FEEDBACK_REPLY_STATUSES).optional(),
  plan: z.enum(OPS_FEEDBACK_PLAN_FILTERS).optional(),
  pagePath: z.string().max(200).optional(),
});

export const opsFeedbackMarkAnsweredSchema = z
  .object({
    internal_note: z.string().trim().max(5000).nullable().optional(),
  })
  .strict();

export const opsNotesOptInQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).optional(),
  status: z.enum(["confirmed", "pending", "withdrawn"]).optional(),
});

export const opsSessionRevealSchema = z
  .object({
    userId: z.string().uuid(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();

export const opsSessionRevokeSchema = opsSessionRevealSchema
  .extend({
    confirm: z.literal(true),
  })
  .strict();

export const opsFeedbackReplySchema = z
  .object({
    locale: z.enum(["en", "de"]),
    template: z.enum(["looking_into", "shipped", "not_planned"]),
    body: z.string().trim().min(1).max(FEEDBACK_REPLY_BODY_MAX),
  })
  .strict();

export const opsNotesDraftSendSchema = z
  .object({
    subject: z.string().min(1).max(200),
    body: z.string().min(1).max(8000),
    /** Default true — live send requires an explicit false. */
    dryRun: z.boolean().optional().default(true),
    confirmCount: z.number().int().min(1).max(200).optional(),
  })
  .strict();

export const opsFeedbackUpdateSchema = z
  .object({
    status: z.enum(OPS_FEEDBACK_STATUSES).optional(),
    internal_note: z.string().trim().max(5000).nullable().optional(),
  })
  .strict()
  .refine(
    (value) => value.status !== undefined || value.internal_note !== undefined,
    { message: "No updates provided" },
  );
