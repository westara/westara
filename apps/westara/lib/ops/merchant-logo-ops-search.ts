import "server-only";

import { searchLogoDevBrands } from "@/lib/captain/merchants/logo-dev-client";
import { merchantLogoLabelText } from "@/lib/captain/merchants/merchant-logo-queue-shared";
import type {
  MerchantLogoSearchMethod,
  MerchantLogoSearchResponse,
} from "@/lib/captain/merchants/merchant-logo-search-shared";

/**
 * Brand Search for a cleaned company name on Merchant marks.
 * A booking line is refused before any Logo.dev call.
 */
export async function searchOpsMerchantBrands(
  query: string,
  method: MerchantLogoSearchMethod,
): Promise<MerchantLogoSearchResponse | null> {
  const clean = merchantLogoLabelText(query);
  if (!clean) return null;
  return searchLogoDevBrands(clean, method);
}
