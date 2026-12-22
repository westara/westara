import {
  DEFAULT_MARKETING_LEGAL_OPERATOR,
  EXAMPLE_MARKETING_LEGAL_PHONE,
  EXAMPLE_MARKETING_LEGAL_VAT_ID,
  type MarketingLegalOperator,
} from "@captain/marketing-shared";
import { describe, expect, it } from "vitest";

import {
  buildLegalPostureChecks,
  buildLegalPostureReport,
  hasStreetAddressSignal,
  imprintHtmlHasProviderSignal,
  isExampleOrMissingLegalPhone,
  isExampleOrMissingLegalVat,
  isPlaceholderLegalOperator,
  isPlausibleLegalEmail,
  isPolicyVersionDate,
  privacyHtmlHasSignal,
  summarizeLegalPosture,
  termsHtmlHasSignal,
} from "./legal-posture-shared";

const goodOp = DEFAULT_MARKETING_LEGAL_OPERATOR;

const placeholderOp: MarketingLegalOperator = {
  ...goodOp,
  operatorName: "Westara (early access)",
  addressLines: [
    "Operator details will be published here for commercial GTM.",
    "Until then, contact the early-access channel listed under Help.",
  ],
};

describe("legal posture pure helpers", () => {
  it("detects placeholder operators", () => {
    expect(isPlaceholderLegalOperator(placeholderOp)).toBe(true);
    expect(isPlaceholderLegalOperator(goodOp)).toBe(false);
  });

  it("flags example phone and VAT defaults as not production-final", () => {
    expect(isExampleOrMissingLegalPhone(goodOp.phone)).toBe(true);
    expect(isExampleOrMissingLegalVat(goodOp.vatId)).toBe(true);
    expect(isExampleOrMissingLegalPhone(EXAMPLE_MARKETING_LEGAL_PHONE)).toBe(
      true,
    );
    expect(isExampleOrMissingLegalVat(EXAMPLE_MARKETING_LEGAL_VAT_ID)).toBe(
      true,
    );
    expect(isExampleOrMissingLegalPhone("+49 69 12345678")).toBe(false);
    expect(isExampleOrMissingLegalVat("DE123456789")).toBe(false);
  });

  it("validates street, email, policy version", () => {
    expect(hasStreetAddressSignal(goodOp.addressLines)).toBe(true);
    expect(hasStreetAddressSignal(["Somewhere"])).toBe(false);
    expect(isPlausibleLegalEmail("a@b.co")).toBe(true);
    expect(isPlausibleLegalEmail("nope")).toBe(false);
    expect(isPolicyVersionDate("2026-07-28")).toBe(true);
    expect(isPolicyVersionDate("soon")).toBe(false);
  });

  it("smokes HTML signals", () => {
    expect(
      imprintHtmlHasProviderSignal(
        "<html>Impressum Nina Beispiel GbR Mittelweg 26 60318 Frankfurt</html>",
      ),
    ).toBe(true);
    expect(
      imprintHtmlHasProviderSignal(
        "Operator details will be published here for commercial GTM.",
      ),
    ).toBe(false);
    expect(privacyHtmlHasSignal("Datenschutzerklärung Art. 6 DSGVO")).toBe(
      true,
    );
    expect(termsHtmlHasSignal("Widerrufsbelehrung AGB")).toBe(true);
  });

  it("fails required checks for placeholders", () => {
    const checks = buildLegalPostureChecks({
      operator: placeholderOp,
      probes: null,
    });
    expect(checks.find((c) => c.id === "no_placeholder")?.pass).toBe(false);
    expect(checks.find((c) => c.id === "street_address")?.pass).toBe(false);
    const summary = summarizeLegalPosture(checks);
    expect(summary.status).toBe("error");
  });

  it("passes required identity for default GbR when probes ok", () => {
    const probes = [
      {
        path: "/imprint" as const,
        url: "https://www.westara.io/imprint",
        ok: true,
        statusCode: 200,
        hasExpectedSignal: true,
        detail: "200 · signal ok",
      },
      {
        path: "/privacy" as const,
        url: "https://www.westara.io/privacy",
        ok: true,
        statusCode: 200,
        hasExpectedSignal: true,
        detail: "200 · signal ok",
      },
      {
        path: "/terms" as const,
        url: "https://www.westara.io/terms",
        ok: true,
        statusCode: 200,
        hasExpectedSignal: true,
        detail: "200 · signal ok",
      },
    ];
    const report = buildLegalPostureReport({
      generatedAt: "2026-07-28T00:00:00.000Z",
      operator: goodOp,
      source: "defaults",
      marketingOrigin: "https://www.westara.io",
      links: {
        privacyHref: "https://www.westara.io/privacy",
        imprintHref: "https://www.westara.io/imprint",
        termsHref: "https://www.westara.io/terms",
      },
      probes,
    });
    expect(report.status).toBe("ok");
    expect(report.detail).toMatch(/look good/i);
    expect(report.operator.source).toBe("defaults");
    expect(report.links.plansHref).toBe("https://www.westara.io/plans");
    expect(report.playbook.length).toBeGreaterThan(2);
    expect(
      report.checks
        .filter((c) => c.severity === "required")
        .every((c) => c.pass),
    ).toBe(true);
    expect(report.checks.find((c) => c.id === "phone_optional")?.pass).toBe(
      true,
    );
    expect(report.checks.find((c) => c.id === "phone_optional")?.detail).toBe(
      "Not published",
    );
    expect(report.checks.find((c) => c.id === "vat_optional")?.detail).toBe(
      "Not published",
    );
  });

  it("warns when public probes fail", () => {
    const checks = buildLegalPostureChecks({
      operator: goodOp,
      probes: [
        {
          path: "/imprint",
          url: "https://www.westara.io/imprint",
          ok: false,
          statusCode: 404,
          hasExpectedSignal: false,
          detail: "404",
        },
        {
          path: "/privacy",
          url: "https://www.westara.io/privacy",
          ok: true,
          statusCode: 200,
          hasExpectedSignal: true,
          detail: "ok",
        },
        {
          path: "/terms",
          url: "https://www.westara.io/terms",
          ok: true,
          statusCode: 200,
          hasExpectedSignal: true,
          detail: "ok",
        },
      ],
    });
    expect(summarizeLegalPosture(checks).status).toBe("error");
  });
});
