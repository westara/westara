import { z } from "zod";

export const captainTotpCodeSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
});

export const captainTwoFactorRecoveryCodeSchema = z.object({
  code: z.string().min(8).max(40),
});

export const captainTwoFactorVerifySchema = z
  .object({
    code: z.string().min(6).max(40),
    recovery: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.recovery) return;
    if (!/^\d{6}$/.test(value.code)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid code",
        path: ["code"],
      });
    }
  });
