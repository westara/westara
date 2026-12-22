/**
 * Absolute marketing privacy, imprint, and terms URLs for the signed-in app.
 * Callers pass the marketing origin from the existing site resolver.
 * English stays on the bare path. Every other catalog locale is a prefix.
 */
import {
  type MarketingLegalHrefs,
  marketingLegalHrefsWithHandoff,
} from "@captain/marketing-shared";

export function appLegalPageHrefs(
  locale: string | null | undefined,
  baseOrigin: string,
  theme?: string | null,
): MarketingLegalHrefs {
  return marketingLegalHrefsWithHandoff(baseOrigin, { locale, theme });
}
