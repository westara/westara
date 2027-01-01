import { z } from "zod";

import {
  CONTRACT_CADENCES,
  CONTRACT_CONFIRM_MAX,
  CONTRACT_CREATE_STATUSES,
  CONTRACT_KINDS,
  CONTRACT_STATUSES,
} from "@/lib/captain/contracts/contracts-shared";
import {
  art9GuardedContractDisplayNameSchema,
  art9GuardedOptionalNullableCategorySchema,
} from "@/lib/validations/art9-placeholder-write-guard";

const optionalDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .optional();

export const householdContractWriteSchema = z.object({
  displayName: art9GuardedContractDisplayNameSchema(),
  category: art9GuardedOptionalNullableCategorySchema(),
  lastAmount: z.number().finite().nonnegative().nullable().optional(),
  currency: z.string().trim().length(3).optional(),
  cadence: z.enum(CONTRACT_CADENCES).optional(),
  status: z.enum(CONTRACT_CREATE_STATUSES).optional(),
  kind: z.enum(CONTRACT_KINDS).nullable().optional(),
  startDate: optionalDate,
  minimumTermUntil: optionalDate,
  noticePeriodDays: z.number().int().min(0).max(3650).nullable().optional(),
  noticeBy: optionalDate,
  nextRenewal: optionalDate,
  customerNumber: z.string().trim().max(64).nullable().optional(),
  paymentAccountId: z.string().uuid().nullable().optional(),
  linkedLoanAccountId: z.string().uuid().nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  monthlyEquivalent: z.number().finite().nonnegative().nullable().optional(),
  evidenceTransactionIds: z.array(z.string().uuid()).max(200).optional(),
});

export const householdContractPatchSchema = householdContractWriteSchema
  .partial()
  .extend({
    displayName: art9GuardedContractDisplayNameSchema().optional(),
    status: z.enum(CONTRACT_STATUSES).optional(),
  });

/** The suggestions the captain saw and confirms together. */
export const householdContractConfirmSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(CONTRACT_CONFIRM_MAX),
});

/** A price change as the captain saw it, to become its own contract. */
export const householdContractSeparatePriceSchema = z.object({
  amount: z.number().finite().positive(),
  suggestionIds: z.array(z.string().uuid()).min(1).max(CONTRACT_CONFIRM_MAX),
});

export const householdContractSplitAmountSchema = z.object({
  amount: z.number().finite().positive(),
  displayName: art9GuardedContractDisplayNameSchema(),
  contractAmount: z.number().finite().nonnegative().nullable().optional(),
});

export const householdContractFromActualsSchema = z.object({
  transactionId: z.string().uuid(),
  unmark: z.boolean().optional(),
  learnOnEdit: z.boolean().optional(),
});

export type HouseholdContractWriteInput = z.infer<
  typeof householdContractWriteSchema
>;
export type HouseholdContractPatchInput = z.infer<
  typeof householdContractPatchSchema
>;
export type HouseholdContractSeparatePriceInput = z.infer<
  typeof householdContractSeparatePriceSchema
>;
