/**
 * Local institution marks. finAPI `logos/REVOLUT` is a wide wordmark that
 * clips in a 24 px well; `icons/REVOLUT` is the square R — use that as default.
 */

export const REVOLUT_INSTITUTION_MARK_HREF = "/institutions/revolut-mark.png";

const FINAPI_REVOLUT_ASSET = /\/(?:icons|logos)\/REVOLUT\//i;

export function isRevolutInstitutionName(
  name: string | null | undefined,
): boolean {
  const n = name?.trim().toLowerCase() ?? "";
  return (
    n === "revolut" || n.startsWith("revolut ") || n.startsWith("revolut,")
  );
}

/** Square Revolut R for catalog + stored AIS URLs. */
export function canonicalInstitutionLogo(
  logo: string | null | undefined,
  institutionName?: string | null,
): string | null {
  const raw = logo?.trim() || null;
  if (
    isRevolutInstitutionName(institutionName) ||
    (raw != null && FINAPI_REVOLUT_ASSET.test(raw))
  ) {
    return REVOLUT_INSTITUTION_MARK_HREF;
  }
  return raw;
}
