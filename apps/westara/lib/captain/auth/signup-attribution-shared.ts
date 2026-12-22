/**
 * Client-safe signup attribution from marketing query (`plan`, `source`, `ref`, `code`, `utm_*`).
 * Persist on register; never trust raw client strings — sanitize again on the server.
 */

import {
  campaignRefWithoutReferralCode,
  type ProductAuthHandoffQuery,
  type ProductSignUpPlanQuery,
  parseProductSignUpPlanQuery,
  sanitizeAuthSource,
  sanitizeProductAuthHandoffQuery,
} from "@captain/marketing-shared";

export type SignupAttribution = {
  plan: ProductSignUpPlanQuery | null;
  source: string | null;
  ref: string | null;
  code: string | null;
  utm: ProductAuthHandoffQuery;
};

export type SignupAttributionPayload = {
  plan?: string;
  source?: string;
  ref?: string;
  code?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
};

function firstParam(
  value: string | string[] | null | undefined,
): string | undefined {
  if (Array.isArray(value)) return value[0]?.trim() || undefined;
  return value?.trim() || undefined;
}

export function parseSignupAttribution(
  input:
    | URLSearchParams
    | SignupAttributionPayload
    | Record<string, string | string[] | undefined | null>
    | null
    | undefined,
): SignupAttribution {
  const asParams =
    input instanceof URLSearchParams
      ? input
      : new URLSearchParams(
          Object.entries(input ?? {}).flatMap(([key, value]) => {
            const first = firstParam(value);
            return first ? [[key, first]] : [];
          }),
        );

  const handoff = sanitizeProductAuthHandoffQuery(asParams);
  const utm: ProductAuthHandoffQuery = {};
  if (handoff.utm_source) utm.utm_source = handoff.utm_source;
  if (handoff.utm_medium) utm.utm_medium = handoff.utm_medium;
  if (handoff.utm_campaign) utm.utm_campaign = handoff.utm_campaign;
  if (handoff.utm_content) utm.utm_content = handoff.utm_content;
  if (handoff.utm_term) utm.utm_term = handoff.utm_term;
  return {
    plan: parseProductSignUpPlanQuery(asParams.get("plan")),
    source: sanitizeAuthSource(asParams.get("source")) ?? null,
    ref: handoff.ref ?? null,
    code: handoff.code ?? null,
    utm,
  };
}

/** A referral-shaped `ref` is an invitation code, not a campaign tag. */
export function signupAttributionWithoutReferralCode(
  attribution: SignupAttribution,
): SignupAttribution {
  return {
    ...attribution,
    ref: campaignRefWithoutReferralCode(attribution.ref),
  };
}

export function signupAttributionHasValues(
  attribution: SignupAttribution,
): boolean {
  return Boolean(
    attribution.plan ||
      attribution.source ||
      attribution.ref ||
      attribution.code ||
      attribution.utm.utm_source ||
      attribution.utm.utm_medium ||
      attribution.utm.utm_campaign ||
      attribution.utm.utm_content ||
      attribution.utm.utm_term,
  );
}

/** JSON body fragment for `/api/auth/register` — omit empty. */
export function signupAttributionToPayload(
  attribution: SignupAttribution,
): SignupAttributionPayload | undefined {
  if (!signupAttributionHasValues(attribution)) return undefined;
  return {
    ...(attribution.plan ? { plan: attribution.plan } : {}),
    ...(attribution.source ? { source: attribution.source } : {}),
    ...(attribution.ref ? { ref: attribution.ref } : {}),
    ...(attribution.code ? { code: attribution.code } : {}),
    ...(attribution.utm.utm_source
      ? { utm_source: attribution.utm.utm_source }
      : {}),
    ...(attribution.utm.utm_medium
      ? { utm_medium: attribution.utm.utm_medium }
      : {}),
    ...(attribution.utm.utm_campaign
      ? { utm_campaign: attribution.utm.utm_campaign }
      : {}),
    ...(attribution.utm.utm_content
      ? { utm_content: attribution.utm.utm_content }
      : {}),
    ...(attribution.utm.utm_term ? { utm_term: attribution.utm.utm_term } : {}),
  };
}
