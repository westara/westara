/**
 * Quiet legal footer for transactional mail + storage parse for Ops identity.
 * Full Impressum stays on www — this is sender identity + legal links only.
 * Optional phone / VAT stay off email; they appear on Imprint only when set.
 */

import type { MarketingLegalOperator } from "./legal-content-shared";
import {
  DEFAULT_MARKETING_LEGAL_OPERATOR,
  resolveMarketingLegalOperator,
} from "./legal-content-shared";
import {
  joinPartnersWith,
  marketingLegalStreetCityLines,
} from "./legal-locale-fill";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export type LegalEmailFooterLabels = {
  imprint: string;
  privacy: string;
};

export function legalEmailFooterLabels(
  locale: string | null | undefined,
): LegalEmailFooterLabels {
  if (locale === "de") {
    return { imprint: "Impressum", privacy: "Datenschutz" };
  }
  if (locale === "fr") {
    return { imprint: "Mentions légales", privacy: "Confidentialité" };
  }
  if (locale === "it") {
    return { imprint: "Note legali", privacy: "Privacy" };
  }
  if (locale === "es") {
    return { imprint: "Aviso legal", privacy: "Privacidad" };
  }
  if (locale === "ru") {
    return { imprint: "Импрессум", privacy: "Конфиденциальность" };
  }
  if (locale === "nl") {
    return { imprint: "Colofon", privacy: "Privacy" };
  }
  if (locale === "da") {
    return { imprint: "Juridiske oplysninger", privacy: "Privatliv" };
  }
  if (locale === "pl") {
    return { imprint: "Nota prawna", privacy: "Prywatność" };
  }
  if (locale === "pt") {
    return { imprint: "Aviso legal", privacy: "Privacidade" };
  }
  if (locale === "el") {
    return { imprint: "Νομικές πληροφορίες", privacy: "Απόρρητο" };
  }
  return { imprint: "Imprint", privacy: "Privacy" };
}

export type LegalEmailFooterHrefs = {
  imprintHref: string;
  privacyHref: string;
};

/** Warm light gray — recedes under the body; same color for text + links. */
const LEGAL_EMAIL_FOOTER_MUTED = "#6F6B64";
const LEGAL_EMAIL_FOOTER_SEP = " · ";

/** Comma between identity parts: "Westara GbR, Inhaber …, Mittelweg 26, 60318 Frankfurt am Main". */
const LEGAL_EMAIL_FOOTER_COMMA = ", ";

/** Street and city joined with commas. The country stays on the Impressum. */
export function legalOperatorAddressLine(
  operator: Pick<MarketingLegalOperator, "addressLines">,
): string {
  return marketingLegalStreetCityLines(operator.addressLines).join(
    LEGAL_EMAIL_FOOTER_COMMA,
  );
}

/** "<operator>, Inhaber <Partner A> und <Partner B>, <street>, <postcode city>". Real names stay in the allowlisted legal defaults. */
export function legalEmailFooterPostalLine(
  operator: Pick<MarketingLegalOperator, "operatorName" | "addressLines"> & {
    partners?: MarketingLegalOperator["partners"];
  },
): string {
  return [
    legalOperatorNameWithPartners(operator),
    legalOperatorAddressLine(operator),
  ]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(LEGAL_EMAIL_FOOTER_COMMA);
}

/** "Westara GbR, Inhaber <Partner A> und <Partner B>" (L-58 identity line; DE legal identity in every locale). */
export function legalOperatorNameWithPartners(
  operator: Pick<MarketingLegalOperator, "operatorName"> & {
    partners?: MarketingLegalOperator["partners"];
  },
): string {
  const name = operator.operatorName.trim();
  const partners = (operator.partners ?? [])
    .map((p) => p.trim())
    .filter(Boolean);
  if (!name || partners.length === 0) return name;
  return `${name}, Inhaber ${joinPartnersWith(partners, "und")}`;
}

/** Company line printed in every transactional email footer (default operator). */
export const WESTARA_EMAIL_COMPANY_LINE = legalEmailFooterPostalLine(
  DEFAULT_MARKETING_LEGAL_OPERATOR,
);

function legalEmailFooterIdentityLine(
  operator: Pick<MarketingLegalOperator, "operatorName" | "email"> & {
    addressLines: MarketingLegalOperator["addressLines"];
    partners?: MarketingLegalOperator["partners"];
  },
): string {
  return [legalEmailFooterPostalLine(operator), operator.email]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(LEGAL_EMAIL_FOOTER_SEP);
}

function mutedLegalEmailLink(href: string, label: string): string {
  return `<a href="${href}" style="color:${LEGAL_EMAIL_FOOTER_MUTED};text-decoration:none;">${label}</a>`;
}

export function buildLegalEmailFooterPlain(
  operator: MarketingLegalOperator,
  hrefs: LegalEmailFooterHrefs,
  labels: LegalEmailFooterLabels = legalEmailFooterLabels("en"),
): string {
  return [
    legalEmailFooterIdentityLine(operator),
    `${labels.imprint}: ${hrefs.imprintHref}`,
    `${labels.privacy}: ${hrefs.privacyHref}`,
  ]
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

export function buildLegalEmailFooterHtml(
  operator: MarketingLegalOperator,
  hrefs: LegalEmailFooterHrefs,
  labels: LegalEmailFooterLabels = legalEmailFooterLabels("en"),
): string {
  const line = `margin:0;padding:0;color:${LEGAL_EMAIL_FOOTER_MUTED};font-size:12px;line-height:1.6;text-align:left;`;
  const blocks: string[] = [];
  const postal = escapeHtml(legalEmailFooterPostalLine(operator));
  if (postal) {
    blocks.push(`<p style="${line}">${postal}</p>`);
  }

  const links: string[] = [];
  const email = escapeHtml(operator.email.trim());
  if (email) {
    links.push(
      mutedLegalEmailLink(escapeHtml(`mailto:${operator.email}`), email),
    );
  }
  links.push(
    mutedLegalEmailLink(
      escapeHtml(hrefs.imprintHref),
      escapeHtml(labels.imprint),
    ),
  );
  links.push(
    mutedLegalEmailLink(
      escapeHtml(hrefs.privacyHref),
      escapeHtml(labels.privacy),
    ),
  );
  blocks.push(
    `<p style="${line}padding:3px 0 0 0;">${links.join(LEGAL_EMAIL_FOOTER_SEP)}</p>`,
  );
  return blocks.join("");
}

function asStringList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter(Boolean);
  }
  if (typeof raw === "string") {
    return raw
      .split(/;|,|\n/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Accept a stored Ops payload or a form bag. Returns null when unusable
 * (empty / missing legal name) so callers fall back to env + defaults.
 */
export function parseStoredLegalOperator(
  raw: unknown,
): MarketingLegalOperator | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const operatorName =
    typeof o.operatorName === "string" ? o.operatorName.trim() : "";
  if (operatorName.length < 2) return null;

  const addressLines =
    asStringList(o.addressLines).length > 0
      ? asStringList(o.addressLines)
      : asStringList(o.address);

  return resolveMarketingLegalOperator({
    serviceName: typeof o.serviceName === "string" ? o.serviceName : null,
    operatorName,
    legalForm: typeof o.legalForm === "string" ? o.legalForm : null,
    partners: asStringList(o.partners).join(", "),
    address: addressLines.join("\n"),
    email: typeof o.email === "string" ? o.email : null,
    phone: typeof o.phone === "string" ? o.phone : null,
    vatId: typeof o.vatId === "string" ? o.vatId : null,
    jurisdiction: typeof o.jurisdiction === "string" ? o.jurisdiction : null,
    policyVersion: typeof o.policyVersion === "string" ? o.policyVersion : null,
  });
}

/** JSON snapshot written by Ops (complete identity, not a patch). */
export function legalOperatorToStorage(
  operator: MarketingLegalOperator,
): Record<string, unknown> {
  return {
    serviceName: operator.serviceName,
    operatorName: operator.operatorName,
    legalForm: operator.legalForm,
    partners: operator.partners,
    addressLines: operator.addressLines,
    email: operator.email,
    phone: operator.phone,
    vatId: operator.vatId,
    jurisdiction: operator.jurisdiction,
    policyVersion: operator.policyVersion,
  };
}

export type LegalOperatorFormInput = {
  serviceName: string;
  operatorName: string;
  legalForm: string;
  partners: string;
  address: string;
  email: string;
  phone: string;
  vatId: string;
  jurisdiction: string;
  policyVersion: string;
};

export function legalOperatorToFormInput(
  operator: MarketingLegalOperator,
): LegalOperatorFormInput {
  return {
    serviceName: operator.serviceName,
    operatorName: operator.operatorName,
    legalForm: operator.legalForm,
    partners: operator.partners.join("\n"),
    address: operator.addressLines.join("\n"),
    email: operator.email,
    phone: operator.phone ?? "",
    vatId: operator.vatId ?? "",
    jurisdiction: operator.jurisdiction,
    policyVersion: operator.policyVersion,
  };
}
