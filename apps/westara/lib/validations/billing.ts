import { z } from "zod";

import { isSupportAmountCents } from "@/lib/billing/support-amount-shared";

export const donationCheckoutSchema = z
  .object({
    kind: z.enum(["one_time", "recurring"]),
    amountCents: z.number().int(),
  })
  .refine((value) => isSupportAmountCents(value.kind, value.amountCents), {
    path: ["amountCents"],
  });

export const subscriptionCheckoutSchema = z.object({
  plan: z.enum(["saas_pro", "saas_family"]),
  /** Payment rail — default stripe for backward compatibility. */
  paymentMethod: z.enum(["stripe", "btcpay"]).optional().default("stripe"),
  /** Funnel attribution — partner nudge, usage tab, etc. */
  source: z.string().trim().max(40).optional(),
  /** Live GTM offer slug — selects Stripe price when published. */
  offer: z
    .string()
    .trim()
    .max(64)
    .regex(/^[a-z0-9]+(?:_[a-z0-9]+)*$/)
    .optional(),
  /** Prefer yearly price on multi-interval offers. */
  interval: z.enum(["month", "year"]).optional(),
  /** Customer-facing promo code (shown at Checkout when no coupon id). */
  promo: z.string().trim().max(64).optional(),
  /** Stripe coupon id — applied as Checkout discount. */
  coupon: z.string().trim().max(120).optional(),
  /**
   * § 356 Abs. 5 BGB — express request to begin digital performance early.
   * Required true for paid consumer checkout.
   */
  requestEarlyPerformance: z.literal(true),
  /**
   * § 356 Abs. 5 BGB — acknowledgement that withdrawal right is lost once performance begins.
   * Required true for paid consumer checkout.
   */
  acknowledgeLossOfWithdrawal: z.literal(true),
});
