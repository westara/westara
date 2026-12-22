/**
 * Fill translated legal templates. Operator fields stay interpolated.
 * A phone line that still contains {{phone}} is omitted when no public phone is set.
 */

import type { MarketingLegalOperator } from "./legal-content-shared";

/** Drop the whole phone line, including the newline that separated it from the previous line. */
const PHONE_LINE = /\n?[^\n]*\{\{phone\}\}[^\n]*/g;
const COUNTRY_LINE = /\n?[^\n]*\{\{addressCountry\}\}[^\n]*/g;

/** "A und B" / "A, B und C" — the conjunction comes from the template. */
export function joinPartnersWith(
  partners: string[],
  conjunction: string,
): string {
  if (partners.length <= 1) return partners.join("");
  return `${partners.slice(0, -1).join(", ")} ${conjunction} ${partners[partners.length - 1]}`;
}

/** Country stays on the Impressum address block, off the one-line identity. */
const LEGAL_IDENTITY_COUNTRIES = new Set(["Deutschland", "Germany"]);

export function marketingLegalStreetCityLines(
  addressLines: readonly string[],
): string[] {
  return addressLines
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !LEGAL_IDENTITY_COUNTRIES.has(line));
}

export function marketingLegalCountryLine(
  addressLines: readonly string[],
): string | null {
  for (const line of addressLines) {
    const trimmed = line.trim();
    if (LEGAL_IDENTITY_COUNTRIES.has(trimmed)) return trimmed;
  }
  return null;
}

/**
 * "<operator>, Inhaber <Partner A> und <Partner B>, <street>, <postcode city>".
 * German legal identity in every locale. Partner order is the operator array.
 * Real names stay in the allowlisted legal defaults.
 */
export function marketingLegalProviderLine(
  operator: Pick<
    MarketingLegalOperator,
    "operatorName" | "partners" | "addressLines"
  >,
): string {
  const who = `${operator.operatorName.trim()}, Inhaber ${joinPartnersWith(operator.partners, "und")}`;
  const place = marketingLegalStreetCityLines(operator.addressLines).join(", ");
  return place ? `${who}, ${place}` : who;
}

/** Provider line, then country, email, and an optional phone line. */
export function marketingLegalControllerBlock(
  operator: Pick<
    MarketingLegalOperator,
    "operatorName" | "partners" | "addressLines" | "email"
  >,
  emailLabel: string,
  phoneLine: string | null,
): string {
  return [
    marketingLegalProviderLine(operator),
    marketingLegalCountryLine(operator.addressLines),
    `${emailLabel}${operator.email}`,
    phoneLine,
  ]
    .filter((line): line is string => Boolean(line))
    .join("\n");
}

/** Template token: {{partnersJoin:und}} → "<Partner A> und <Partner B>". */
const PARTNERS_JOIN = /\{\{partnersJoin:([^}]+)\}\}/g;

export function fillLegalTemplate(
  template: string,
  op: MarketingLegalOperator,
  phone: string | null,
): string {
  let text = template;
  if (phone) {
    text = text.replaceAll("{{phone}}", phone);
  } else {
    text = text.replace(PHONE_LINE, "");
  }
  const country = marketingLegalCountryLine(op.addressLines);
  if (country) {
    text = text.replaceAll("{{addressCountry}}", country);
  } else {
    text = text.replace(COUNTRY_LINE, "");
  }
  return text
    .replace(PARTNERS_JOIN, (_match, conjunction: string) =>
      joinPartnersWith(op.partners, conjunction),
    )
    .replaceAll("{{providerLine}}", marketingLegalProviderLine(op))
    .replaceAll("{{operatorName}}", op.operatorName)
    .replaceAll("{{legalForm}}", op.legalForm)
    .replaceAll("{{partners}}", op.partners.join(", "))
    .replaceAll("{{addressLines}}", op.addressLines.join("\n"))
    .replaceAll("{{addressComma}}", op.addressLines.join(", "))
    .replaceAll("{{email}}", op.email)
    .replaceAll("{{jurisdiction}}", op.jurisdiction)
    .replaceAll("{{policyVersion}}", op.policyVersion)
    .replaceAll("{{vat}}", op.vatId ?? "");
}
