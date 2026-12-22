/** Zod for Transport → Domain. No secrets. */

import { z } from "zod";

import {
  AGGREGATION_CONNECT_SCOPES,
  AGGREGATION_PROVIDER_IDS,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";

export const aggregationConnectScopeSchema = z.enum(AGGREGATION_CONNECT_SCOPES);

export const aggregationCountrySchema = z
  .string()
  .trim()
  .length(2)
  .transform((value) => value.toUpperCase());

export const aggregationProviderSchema = z.enum(AGGREGATION_PROVIDER_IDS);

export const bankAisMapItemSchema = z
  .object({
    connectionId: z.string().uuid(),
    action: z.enum(["link", "create", "skip"]),
    accountId: z.string().uuid().optional(),
  })
  .strict()
  .superRefine((item, ctx) => {
    if (item.action === "link" && !item.accountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "accountId required",
        path: ["accountId"],
      });
    }
  });

export const bankAisMapBodySchema = z
  .object({
    items: z.array(bankAisMapItemSchema).min(1).max(40),
  })
  .strict();

export const bankAisMapSuggestBodySchema = z
  .object({
    locale: z.enum(["en", "de"]).optional(),
  })
  .strict();

export const startAggregationSessionSchema = z
  .object({
    institutionId: z.string().trim().min(2).max(128),
    institutionName: z.string().trim().max(200).optional(),
    institutionLogoUrl: z.string().trim().max(500).optional(),
    country: aggregationCountrySchema.optional(),
    returnTo: z.string().trim().max(32).optional(),
    accountId: z.string().uuid().optional(),
    scope: aggregationConnectScopeSchema.optional(),
    /** Every ticked cluster. One Web Form asks for all of them. */
    scopes: z.array(aggregationConnectScopeSchema).max(6).optional(),
    provider: aggregationProviderSchema.optional(),
    /** Second login at the same bank (different credentials). Skip add-more divert. */
    forceFreshImport: z.boolean().optional(),
  })
  .strict();

export const removeAggregationScopesSchema = z
  .object({
    scopes: z.array(aggregationConnectScopeSchema).min(1).max(6),
  })
  .strict();

export const startAggregationUpdateSchema = z
  .object({
    returnTo: z.string().trim().max(32).optional(),
    scope: aggregationConnectScopeSchema.optional(),
    scopes: z.array(aggregationConnectScopeSchema).max(6).optional(),
    /** Confirmed second sign-in. Requires scopes. Never a renew. */
    consentRefresh: z.boolean().optional(),
  })
  .strict();

export const aggregationCallbackQuerySchema = z
  .object({
    ref: z.string().trim().min(1).max(200).optional(),
    state: z.string().trim().min(1).max(200).optional(),
    code: z.string().trim().min(1).max(2000).optional(),
    error: z.string().trim().max(200).optional(),
    baReentry: z.string().trim().min(1).max(64).optional(),
  })
  .strict();

/** Aggregator server callback (finAPI AIS `callbacks.finalised`). Extra keys ignored. */
export const aggregationVendorCallbackBodySchema = z
  .object({
    webFormId: z.string().trim().min(1).max(200).optional(),
    status: z.string().trim().max(64).optional(),
    taskId: z.string().trim().min(1).max(200).optional(),
    webForm: z
      .object({
        id: z.string().trim().min(1).max(200).optional(),
        status: z.string().trim().max(64).optional(),
      })
      .optional(),
  })
  .passthrough();

export type AggregationVendorCallbackBody = z.infer<
  typeof aggregationVendorCallbackBodySchema
>;

export type AggregationVendorCallbackOutcome = "complete" | "failed" | "ignore";

export function vendorSessionIdFromCallback(
  body: AggregationVendorCallbackBody,
): string | null {
  return body.webFormId?.trim() || body.webForm?.id?.trim() || null;
}

export function vendorCallbackStatusFromPayload(
  body: AggregationVendorCallbackBody,
): string | null {
  return body.webForm?.status?.trim() || body.status?.trim() || null;
}

export function aggregationVendorCallbackOutcome(
  status: string | null | undefined,
): AggregationVendorCallbackOutcome {
  const normalized = (status ?? "").trim().toUpperCase();
  if (!normalized) return "ignore";
  if (normalized === "COMPLETED") return "complete";
  if (
    normalized === "COMPLETED_WITH_ERROR" ||
    normalized === "EXPIRED" ||
    normalized === "ABORTED"
  ) {
    return "failed";
  }
  return "ignore";
}

export type StartAggregationSessionInput = z.infer<
  typeof startAggregationSessionSchema
>;

export type StartAggregationUpdateInput = z.infer<
  typeof startAggregationUpdateSchema
>;
