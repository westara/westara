import { z } from "zod";

import { CAPTAIN_FOCUS_VALUES } from "@/lib/captain/core/captain-focus-shared";
import { ONBOARDING_FUNNEL_STEPS } from "@/lib/onboarding/onboarding-funnel-analytics-shared";
import {
  ianaTimezoneSchema,
  supportedCurrencySchema,
} from "@/lib/validations/captain";

const onboardingFunnelStepSchema = z.enum(ONBOARDING_FUNNEL_STEPS);
const portfolioChoiceSchema = z.enum(["fresh", "import"]);

export const onboardingCompleteSchema = z
  .object({
    profile: z.object({
      displayName: z.string().trim().min(1).max(80),
      baseCurrency: supportedCurrencySchema,
      timezone: ianaTimezoneSchema,
    }),
    portfolioChoice: portfolioChoiceSchema.optional().default("fresh"),
    householdName: z.string().trim().min(1).max(120).optional(),
    partnerEmail: z
      .union([z.string().trim().email().max(255), z.literal("")])
      .optional(),
    captainFocus: z.enum(CAPTAIN_FOCUS_VALUES).optional(),
    assistant: z.enum(["builtin", "mcp", "none"]).optional(),
    analytics: z
      .object({
        totalDurationMs: z.number().int().nonnegative().max(3_600_000),
        exploreFirst: z.boolean().optional(),
        skippedAtStep: onboardingFunnelStepSchema.optional(),
      })
      .optional(),
  })
  .strict();

export const onboardingFunnelAnalyticsSchema = z.discriminatedUnion("event", [
  z
    .object({
      event: z.literal("onboarding.step_completed"),
      step: onboardingFunnelStepSchema,
      captainFocus: z.enum(CAPTAIN_FOCUS_VALUES).optional(),
      portfolioChoice: portfolioChoiceSchema.optional(),
      durationMs: z.number().int().nonnegative().max(3_600_000).optional(),
    })
    .strict(),
  z
    .object({
      event: z.literal("onboarding.abandoned"),
      step: onboardingFunnelStepSchema,
      captainFocus: z.enum(CAPTAIN_FOCUS_VALUES).optional(),
      portfolioChoice: portfolioChoiceSchema.optional(),
      totalDurationMs: z.number().int().nonnegative().max(3_600_000).optional(),
    })
    .strict(),
]);

/** The link from the confirmation email, and the answer about the password. */
export const verifyEmailSchema = z
  .object({
    email: z.string().trim().min(1).max(320),
    token: z.string().trim().min(1).max(200),
    password: z.string().max(200).optional(),
    withoutPassword: z.boolean().optional(),
  })
  .strict();

/** The link to a new sign-in email. The password only when signed out. */
export const confirmEmailChangeSchema = z
  .object({
    token: z.string().trim().min(1).max(200),
    password: z.string().max(200).optional(),
  })
  .strict();

export const resendVerificationSchema = z
  .object({
    email: z.string().email(),
  })
  .strict();
