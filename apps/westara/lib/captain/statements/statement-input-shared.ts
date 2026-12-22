import { z } from "zod";

import { STATEMENT_CADENCES } from "@/lib/captain/statements/statement-shared";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const statementIdSchema = z.string().uuid();
export const statementAsOfSchema = isoDate;

const mixFields = {
  equityPct: z.number().min(0).max(100).nullable().optional(),
  bondPct: z.number().min(0).max(100).nullable().optional(),
  otherPct: z.number().min(0).max(100).nullable().optional(),
};

const accountFields = {
  accountId: z.string().uuid().optional(),
  accountName: z.string().trim().min(1).max(80).optional(),
  managerLabel: z.string().trim().max(80).optional(),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/)
    .optional(),
};

export const statementStrategyCreateSchema = z.object({
  kind: z.literal("strategy"),
  ...accountFields,
  label: z.string().trim().min(1).max(80),
  value: z.number().positive().max(1_000_000_000),
  asOf: isoDate,
  externalRef: z.string().trim().max(40).optional(),
  riskLabel: z.string().trim().max(40).optional(),
  costBasis: z.number().positive().max(1_000_000_000).nullable().optional(),
  cadence: z.enum(STATEMENT_CADENCES).optional(),
  notes: z.string().trim().max(500).optional(),
  ...mixFields,
});

export const statementFundCreateSchema = z.object({
  kind: z.literal("fund"),
  ...accountFields,
  isin: z.string().trim().max(12).optional(),
  wkn: z.string().trim().max(6).optional(),
  name: z.string().trim().min(1).max(120),
  quantity: z.number().positive().max(1_000_000_000),
  nav: z.number().positive().max(1_000_000_000),
  costPerShare: z.number().positive().max(1_000_000_000).nullable().optional(),
  asOf: isoDate,
  /** When converting a strategy sleeve to a fund, remove the old sleeve atomically. */
  replaceStrategyId: z.string().uuid().optional(),
});

export const statementCreateSchema = z.discriminatedUnion("kind", [
  statementStrategyCreateSchema,
  statementFundCreateSchema,
]);

export const statementStrategyPatchSchema = z
  .object({
    label: z.string().trim().min(1).max(80).optional(),
    value: z.number().positive().max(1_000_000_000).optional(),
    asOf: isoDate.optional(),
    /** Date shown when the sheet opened. An earlier save replaces that report. */
    previousAsOf: isoDate.optional(),
    externalRef: z.string().trim().max(40).nullable().optional(),
    riskLabel: z.string().trim().max(40).nullable().optional(),
    managerLabel: z.string().trim().max(80).nullable().optional(),
    costBasis: z.number().positive().max(1_000_000_000).nullable().optional(),
    cadence: z.enum(STATEMENT_CADENCES).optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    includeInTotal: z.boolean().optional(),
    ...mixFields,
  })
  .refine(
    (data) => (data.value == null) === (data.asOf == null),
    "Value and report date must be provided together.",
  );

export const statementFundPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  quantity: z.number().positive().max(1_000_000_000).optional(),
  nav: z.number().positive().max(1_000_000_000),
  costPerShare: z.number().positive().max(1_000_000_000).nullable().optional(),
  asOf: isoDate,
});

export type StatementCreateInput = z.infer<typeof statementCreateSchema>;
export type StatementStrategyPatch = z.infer<
  typeof statementStrategyPatchSchema
>;
export type StatementFundPatch = z.infer<typeof statementFundPatchSchema>;
