/**
 * Pure Ops legal-posture shapes + checklist (DDG / DSGVO public surface).
 * No secrets — public operator identity + URL probes only.
 */

import {
  isPolicyVersionDate as isMarketingPolicyVersionDate,
  type MarketingLegalHrefs,
  type MarketingLegalOperator,
  publicLegalPhone,
  publicLegalVatId,
} from "@captain/marketing-shared";

import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";

export type OpsLegalPagePath = "/imprint" | "/privacy" | "/terms";

export type OpsLegalCheckId =
  | "operator_name"
  | "legal_form"
  | "partners"
  | "street_address"
  | "email"
  | "policy_version"
  | "no_placeholder"
  | "public_imprint"
  | "public_privacy"
  | "public_terms"
  | "phone_optional"
  | "vat_optional";

export type OpsLegalCheckSeverity = "required" | "optional";

export type OpsLegalCheck = {
  id: OpsLegalCheckId;
  label: string;
  severity: OpsLegalCheckSeverity;
  /** true = pass, false = fail, null = not probed / unknown */
  pass: boolean | null;
  detail: string;
};

export type OpsLegalPageProbe = {
  path: OpsLegalPagePath;
  url: string;
  ok: boolean;
  statusCode: number | null;
  hasExpectedSignal: boolean;
  detail: string;
};

export type OpsLegalPostureLinks = MarketingLegalHrefs & {
  plansHref: string;
  marketingOrigin: string;
};

export type OpsLegalOperatorSnapshot = {
  serviceName: string;
  operatorName: string;
  legalForm: string;
  partners: string[];
  addressLines: string[];
  email: string;
  phone: string | null;
  vatId: string | null;
  jurisdiction: string;
  policyVersion: string;
  /** Ops row vs catalog defaults when no row exists. */
  source: "ops" | "defaults";
};

export type OpsLegalPostureReport = {
  generatedAt: string;
  status: OpsHealthStatus;
  detail: string;
  operator: OpsLegalOperatorSnapshot;
  links: OpsLegalPostureLinks;
  checks: OpsLegalCheck[];
  probes: OpsLegalPageProbe[];
  playbook: string[];
};

const PLACEHOLDER_MARKERS = [
  "will be published",
  "early-access channel",
  "operator details will be",
  "until then, contact",
  "commercial gtm",
] as const;

export function isPlaceholderLegalOperator(
  op: Pick<MarketingLegalOperator, "operatorName" | "addressLines">,
): boolean {
  const blob =
    `${op.operatorName}\n${op.addressLines.join("\n")}`.toLowerCase();
  if (blob.includes("early access") && !blob.includes("gbr")) return true;
  return PLACEHOLDER_MARKERS.some((m) => blob.includes(m));
}

/** True when phone is missing or still the documented example value. */
export function isExampleOrMissingLegalPhone(
  phone: string | null | undefined,
): boolean {
  return publicLegalPhone(phone) === null;
}

/** True when VAT is missing or still the documented example USt-IdNr. */
export function isExampleOrMissingLegalVat(
  vatId: string | null | undefined,
): boolean {
  return publicLegalVatId(vatId) === null;
}

export function hasStreetAddressSignal(addressLines: string[]): boolean {
  const lines = addressLines.map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return false;
  const text = lines.join(" ");
  // Street number + postal code-ish or city line
  const hasDigit = /\d/.test(text);
  const hasLetter = /[A-Za-zÄÖÜäöüß]/.test(text);
  return hasDigit && hasLetter && text.length >= 12;
}

export function isPlausibleLegalEmail(email: string): boolean {
  const v = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;
}

/** Same check the public pages use (strict calendar date). */
export const isPolicyVersionDate = isMarketingPolicyVersionDate;

/** Smoke-test imprint HTML for real provider signals (not a full HTML parse). */
export function imprintHtmlHasProviderSignal(html: string): boolean {
  const lower = html.toLowerCase();
  if (PLACEHOLDER_MARKERS.some((m) => lower.includes(m))) return false;
  const hasForm =
    lower.includes("gbr") ||
    lower.includes("gmbh") ||
    lower.includes("ug ") ||
    lower.includes("e.k.") ||
    lower.includes("partner");
  const hasAddr =
    lower.includes("straße") ||
    lower.includes("strasse") ||
    lower.includes("weg") ||
    lower.includes("frankfurt") ||
    /\b\d{5}\b/.test(lower);
  return hasForm || hasAddr || lower.includes("impressum");
}

export function privacyHtmlHasSignal(html: string): boolean {
  const lower = html.toLowerCase();
  return (
    lower.includes("datenschutz") ||
    lower.includes("privacy") ||
    lower.includes("dsgvo") ||
    lower.includes("gdpr") ||
    lower.includes("art. 6") ||
    lower.includes("controller")
  );
}

export function termsHtmlHasSignal(html: string): boolean {
  const lower = html.toLowerCase();
  return (
    lower.includes("widerruf") ||
    lower.includes("withdrawal") ||
    lower.includes("agb") ||
    lower.includes("terms of use") ||
    lower.includes("nutzungsbedingungen")
  );
}

export function operatorSnapshotFromLegal(
  op: MarketingLegalOperator,
  source: "ops" | "defaults",
): OpsLegalOperatorSnapshot {
  return {
    serviceName: op.serviceName,
    operatorName: op.operatorName,
    legalForm: op.legalForm,
    partners: [...op.partners],
    addressLines: [...op.addressLines],
    email: op.email,
    phone: publicLegalPhone(op.phone),
    vatId: publicLegalVatId(op.vatId),
    jurisdiction: op.jurisdiction,
    policyVersion: op.policyVersion,
    source,
  };
}

export function buildLegalPostureLinks(
  marketingOrigin: string,
  legal: MarketingLegalHrefs,
): OpsLegalPostureLinks {
  const base = marketingOrigin.replace(/\/$/, "");
  return {
    marketingOrigin: base,
    privacyHref: legal.privacyHref,
    imprintHref: legal.imprintHref,
    termsHref: legal.termsHref,
    plansHref: `${base}/plans`,
  };
}

export function buildLegalPostureChecks(input: {
  operator: MarketingLegalOperator;
  probes: readonly OpsLegalPageProbe[] | null;
}): OpsLegalCheck[] {
  const { operator, probes } = input;
  const placeholder = isPlaceholderLegalOperator(operator);
  const imprint = probes?.find((p) => p.path === "/imprint") ?? null;
  const privacy = probes?.find((p) => p.path === "/privacy") ?? null;
  const terms = probes?.find((p) => p.path === "/terms") ?? null;

  const checks: OpsLegalCheck[] = [
    {
      id: "operator_name",
      label: "Provider name",
      severity: "required",
      pass: operator.operatorName.trim().length >= 3 && !placeholder,
      detail: operator.operatorName.trim() || "Missing",
    },
    {
      id: "legal_form",
      label: "Legal form",
      severity: "required",
      pass: operator.legalForm.trim().length > 0,
      detail: operator.legalForm.trim() || "Missing",
    },
    {
      id: "partners",
      label: "Managing partners",
      severity: "required",
      pass: operator.partners.length >= 1,
      detail:
        operator.partners.length > 0
          ? operator.partners.join(" · ")
          : "None listed",
    },
    {
      id: "street_address",
      label: "Street address",
      severity: "required",
      pass: hasStreetAddressSignal(operator.addressLines) && !placeholder,
      detail: operator.addressLines.join(", ") || "Missing",
    },
    {
      id: "email",
      label: "Contact email",
      severity: "required",
      pass: isPlausibleLegalEmail(operator.email),
      detail: operator.email || "Missing",
    },
    {
      id: "policy_version",
      label: "Last-updated date",
      severity: "required",
      pass: isPolicyVersionDate(operator.policyVersion),
      detail: operator.policyVersion || "Missing",
    },
    {
      id: "no_placeholder",
      label: "No early-access placeholder",
      severity: "required",
      pass: !placeholder,
      detail: placeholder
        ? "Placeholder name or address still present"
        : "Identity looks final",
    },
    {
      id: "public_imprint",
      label: "Imprint is live",
      severity: "required",
      pass: imprint ? imprint.ok && imprint.hasExpectedSignal : null,
      detail: imprint?.detail ?? "Not checked yet",
    },
    {
      id: "public_privacy",
      label: "Privacy is live",
      severity: "required",
      pass: privacy ? privacy.ok && privacy.hasExpectedSignal : null,
      detail: privacy?.detail ?? "Not checked yet",
    },
    {
      id: "public_terms",
      label: "Terms are live",
      severity: "required",
      pass: terms ? terms.ok && terms.hasExpectedSignal : null,
      detail: terms?.detail ?? "Not checked yet",
    },
    {
      id: "phone_optional",
      label: "Phone",
      severity: "optional",
      pass: true,
      detail: publicLegalPhone(operator.phone) ?? "Not published",
    },
    {
      id: "vat_optional",
      label: "VAT ID",
      severity: "optional",
      pass: true,
      detail: publicLegalVatId(operator.vatId) ?? "Not published",
    },
  ];

  return checks;
}

const HARD_FAIL_CHECK_IDS: ReadonlySet<OpsLegalCheckId> = new Set([
  "no_placeholder",
  "street_address",
  "public_imprint",
  "public_privacy",
  "public_terms",
  "operator_name",
  "email",
]);

export function summarizeLegalPosture(
  checks: readonly OpsLegalCheck[],
): Pick<OpsLegalPostureReport, "status" | "detail"> {
  const required = checks.filter((c) => c.severity === "required");
  const failed = required.filter((c) => c.pass === false);
  const unknown = required.filter((c) => c.pass === null);
  const optionalMissing = checks.filter(
    (c) => c.severity === "optional" && c.pass === false,
  );

  if (failed.length > 0) {
    const titles = failed.slice(0, 2).map((c) => c.label);
    const hard = failed.some((c) => HARD_FAIL_CHECK_IDS.has(c.id));
    return {
      status: hard ? "error" : "warn",
      detail: `Failing: ${titles.join(" · ")}`,
    };
  }

  if (unknown.length > 0) {
    return {
      status: "warn",
      detail: `Identity looks fine · ${unknown.length} public page check(s) still pending`,
    };
  }

  if (optionalMissing.length > 0) {
    return {
      status: "ok",
      detail: `Public pages OK · ${optionalMissing.map((c) => c.label).join(", ")} not published`,
    };
  }

  return {
    status: "ok",
    detail: "Identity and public pages look good",
  };
}

export const LEGAL_POSTURE_PLAYBOOK: string[] = [
  "Edit company identity on the Identity tab — Imprint, footer, and mail update without a deploy.",
  "Privacy and terms body text still ship from git. Identity fields do not.",
  "After a legal-form change (eGbR, GmbH), update form, partners, and address, then refresh this page.",
  "In Stripe Dashboard, set Terms of service and Privacy policy to the www links below.",
  "Phone and VAT ID are optional. Leave them blank to keep them off public pages and mail.",
];

export function buildLegalPostureReport(input: {
  generatedAt: string;
  operator: MarketingLegalOperator;
  source: "ops" | "defaults";
  marketingOrigin: string;
  links: MarketingLegalHrefs;
  probes: readonly OpsLegalPageProbe[];
}): OpsLegalPostureReport {
  const checks = buildLegalPostureChecks({
    operator: input.operator,
    probes: input.probes,
  });
  const { status, detail } = summarizeLegalPosture(checks);

  return {
    generatedAt: input.generatedAt,
    status,
    detail,
    operator: operatorSnapshotFromLegal(input.operator, input.source),
    links: buildLegalPostureLinks(input.marketingOrigin, input.links),
    checks,
    probes: [...input.probes],
    playbook: [...LEGAL_POSTURE_PLAYBOOK],
  };
}
