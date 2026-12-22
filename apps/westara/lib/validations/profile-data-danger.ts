import { z } from "zod";

import {
  CLEAR_BUDGET_CONFIRM_PHRASE,
  CLEAR_PORTFOLIO_CONFIRM_PHRASE,
  DELETE_ACCOUNT_CONFIRM_PHRASE,
} from "@/lib/captain/profile/data-danger-shared";

export const clearBudgetSchema = z
  .object({
    confirmPhrase: z
      .string()
      .trim()
      .refine((v) => v === CLEAR_BUDGET_CONFIRM_PHRASE, {
        message: `Type ${CLEAR_BUDGET_CONFIRM_PHRASE} to confirm.`,
      }),
  })
  .strict();

export const clearPortfolioSchema = z
  .object({
    confirmPhrase: z
      .string()
      .trim()
      .refine((v) => v === CLEAR_PORTFOLIO_CONFIRM_PHRASE, {
        message: `Type ${CLEAR_PORTFOLIO_CONFIRM_PHRASE} to confirm.`,
      }),
  })
  .strict();

export const deleteCaptainAccountSchema = z
  .object({
    confirmEmail: z.string().trim().email().max(320),
    confirmPhrase: z
      .string()
      .trim()
      .refine((v) => v === DELETE_ACCOUNT_CONFIRM_PHRASE, {
        message: `Type ${DELETE_ACCOUNT_CONFIRM_PHRASE} to confirm.`,
      }),
    /** Required when the account has a password; omitted for magic-link-only. */
    currentPassword: z.string().max(200).optional(),
    totpCode: z.string().min(6).max(40).optional(),
    totpRecovery: z.boolean().optional(),
  })
  .strict();
