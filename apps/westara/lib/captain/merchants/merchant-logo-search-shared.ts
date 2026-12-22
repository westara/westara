/**
 * Staff Brand Search candidates. A hit is a name and a domain.
 * Nothing here pins a mark or accepts the first row.
 */

import { canonicalMerchantDomain } from "@/lib/captain/merchants/merchant-logo-query-shared";

export const MERCHANT_LOGO_SEARCH_LIMIT = 5;

export const MERCHANT_LOGO_SEARCH_METHODS = ["match", "typeahead"] as const;

export type MerchantLogoSearchMethod =
  (typeof MERCHANT_LOGO_SEARCH_METHODS)[number];

export type MerchantLogoSearchCandidate = {
  name: string;
  domain: string;
};

export type MerchantLogoSearchResponse = {
  outcome: "hits" | "none" | "unavailable";
  candidates: MerchantLogoSearchCandidate[];
};

function candidateName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 80) return null;
  for (let index = 0; index < name.length; index += 1) {
    const code = name.charCodeAt(index);
    if (code < 32) return null;
  }
  return name;
}

/**
 * Ranked Logo.dev search rows for a person to choose from.
 * A non-200 answer is unavailable, so it is not treated as "no brand".
 * Lookalikes stay in the list. The first row is not a decision.
 */
export function parseMerchantLogoSearchCandidates(
  status: number,
  body: unknown,
): MerchantLogoSearchResponse {
  if (status !== 200) return { outcome: "unavailable", candidates: [] };
  const list = Array.isArray(body)
    ? body
    : body &&
        typeof body === "object" &&
        Array.isArray((body as { data?: unknown }).data)
      ? (body as { data: unknown[] }).data
      : null;
  if (!list) return { outcome: "unavailable", candidates: [] };
  const candidates: MerchantLogoSearchCandidate[] = [];
  const seen = new Set<string>();
  for (const row of list) {
    if (candidates.length >= MERCHANT_LOGO_SEARCH_LIMIT) break;
    if (!row || typeof row !== "object") continue;
    const name = candidateName((row as { name?: unknown }).name);
    const domain = canonicalMerchantDomain(
      typeof (row as { domain?: unknown }).domain === "string"
        ? (row as { domain: string }).domain
        : "",
    );
    if (!name || !domain || seen.has(domain)) continue;
    seen.add(domain);
    candidates.push({ name, domain });
  }
  if (candidates.length === 0) return { outcome: "none", candidates: [] };
  return { outcome: "hits", candidates };
}
