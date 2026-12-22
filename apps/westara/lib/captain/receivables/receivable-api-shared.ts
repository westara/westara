import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const money = z.number().finite().positive().max(1_000_000_000);

/** Same column as every other Konto. Blank clears it. Missing leaves it alone. */
export const receivableOwnerLabelSchema = z
  .union([z.string().trim().max(64), z.null()])
  .optional()
  .transform((value): string | null | undefined => {
    if (value === undefined) return undefined;
    if (value === null || value.length === 0) return null;
    return value;
  });

const planFields = {
  planKind: z.enum(["one_off", "monthly", "open"]).optional(),
  instalment: money.nullable().optional(),
  firstDue: isoDate.nullable().optional(),
  dueDate: isoDate.nullable().optional(),
  interestRatePa: z.number().finite().min(0).max(100).nullable().optional(),
};

export const receivableCreateSchema = z.object({
  label: z.string().trim().min(1).max(32),
  amount: money,
  date: isoDate,
  currency: z.string().trim().length(3).optional(),
  notes: z.string().max(2000).nullable().optional(),
  includeInTotal: z.boolean().optional(),
  ownerLabel: receivableOwnerLabelSchema,
  ...planFields,
});

export const receivablePatchSchema = receivableCreateSchema.partial().extend({
  label: z.string().trim().min(1).max(32).optional(),
});

export const receivablePaymentSchema = z.object({
  amount: money,
  date: isoDate,
  surplusAsInterest: z.boolean().optional(),
});

export const receivableCloseSchema = z.object({
  kind: z.enum(["forgiven", "written_off"]),
  amount: money.optional(),
  date: isoDate.optional(),
});
