import { describe, expect, it } from "vitest";

import {
  DEFAULT_MARKETING_LEGAL_OPERATOR,
  MARKETING_LEGAL_POLICY_VERSION,
} from "./legal-content-shared";
import {
  buildLegalEmailFooterHtml,
  buildLegalEmailFooterPlain,
  legalEmailFooterLabels,
  legalOperatorToFormInput,
  parseStoredLegalOperator,
  WESTARA_EMAIL_COMPANY_LINE,
} from "./legal-email-footer-shared";

const HREFS = {
  imprintHref: "https://www.westara.io/imprint",
  privacyHref: "https://www.westara.io/privacy",
};

describe("legal email footer", () => {
  it("builds a DE-labeled footer with escaped operator fields", () => {
    const html = buildLegalEmailFooterHtml(
      {
        ...DEFAULT_MARKETING_LEGAL_OPERATOR,
        operatorName: "Mustermann <GbR>",
        email: "legal@westara.io",
      },
      HREFS,
      legalEmailFooterLabels("de"),
      "#123456",
    );
    expect(html).toContain("Mustermann &lt;GbR&gt;");
    expect(html).not.toContain("<GbR>");
    expect(html).toContain("Impressum");
    expect(html).toContain("Datenschutz");
    expect(html).toContain(HREFS.imprintHref);
    expect(html).toContain("mailto:legal@westara.io");
  });

  it("pins the company line printed in every mail footer", () => {
    expect(WESTARA_EMAIL_COMPANY_LINE).toBe(
      "Westara GbR, Inhaber Marco Graf und Olga Graf, Mittelweg 26, 60318 Frankfurt am Main",
    );
  });

  it("renders name, address, and legal links as separate muted lines", () => {
    const html = buildLegalEmailFooterHtml(
      DEFAULT_MARKETING_LEGAL_OPERATOR,
      HREFS,
      legalEmailFooterLabels("en"),
      "#123456",
    );
    expect(html).not.toContain("<br");
    expect(html).not.toContain("border-top");
    // The mail owns the colour: every footer part takes the one passed in.
    expect(new Set(html.match(/#[0-9A-Fa-f]{6}\b/g))).toEqual(
      new Set(["#123456"]),
    );
    expect(html).toContain("font-size:12px");
    expect(html).toContain("line-height:1.6");
    expect(html).toContain("text-align:left");
    expect(html).toContain("text-decoration:none");
    expect(html).toContain(
      "Westara GbR, Inhaber Marco Graf und Olga Graf, Mittelweg 26, 60318 Frankfurt am Main",
    );
    expect(html).not.toContain("Deutschland");
    expect(html.indexOf("Marco Graf")).toBeLessThan(html.indexOf("Olga Graf"));
    expect(html).toMatch(/mailto:legal@westara.io/);
    expect(html).toContain("Imprint");
    expect(html).toContain("Privacy");
  });

  it("labels French legal links for funnel mail", () => {
    expect(legalEmailFooterLabels("fr")).toEqual({
      imprint: "Mentions légales",
      privacy: "Confidentialité",
    });
  });

  it("labels Spanish legal links for funnel mail", () => {
    expect(legalEmailFooterLabels("es")).toEqual({
      imprint: "Aviso legal",
      privacy: "Privacidad",
    });
  });

  it("labels Italian legal links for funnel mail", () => {
    expect(legalEmailFooterLabels("it")).toEqual({
      imprint: "Note legali",
      privacy: "Privacy",
    });
  });

  it("plain text includes name, address, and legal URLs", () => {
    const text = buildLegalEmailFooterPlain(
      DEFAULT_MARKETING_LEGAL_OPERATOR,
      HREFS,
    );
    expect(text).toContain(
      "Westara GbR, Inhaber Marco Graf und Olga Graf, Mittelweg 26, 60318 Frankfurt am Main",
    );
    expect(text.indexOf("Marco Graf")).toBeLessThan(text.indexOf("Olga Graf"));
    expect(text).toContain("Mittelweg 26");
    expect(text).toContain("Imprint: https://www.westara.io/imprint");
    expect(text).not.toMatch(/Telefon|Phone|USt-IdNr|VAT ID|\+49|DE999/);
  });
});

describe("parseStoredLegalOperator", () => {
  it("returns null for empty or nameless payloads", () => {
    expect(parseStoredLegalOperator(null)).toBeNull();
    expect(parseStoredLegalOperator({})).toBeNull();
    expect(parseStoredLegalOperator({ operatorName: " " })).toBeNull();
  });

  it("round-trips a form-shaped payload", () => {
    const form = legalOperatorToFormInput(DEFAULT_MARKETING_LEGAL_OPERATOR);
    const parsed = parseStoredLegalOperator({
      ...form,
      partners: form.partners,
      address: form.address,
    });
    expect(parsed?.operatorName).toBe(
      DEFAULT_MARKETING_LEGAL_OPERATOR.operatorName,
    );
    expect(parsed?.addressLines[0]).toBe("Mittelweg 26");
    expect(parsed?.partners).toEqual(["Marco Graf", "Olga Graf"]);
  });

  it("does not let an older stored policy version hide the current one", () => {
    const older = parseStoredLegalOperator({
      operatorName: "Erika Mustermann und Max Mustermann GbR",
      policyVersion: "2026-08-13",
    });
    expect(older?.policyVersion).toBe(MARKETING_LEGAL_POLICY_VERSION);
    const newer = parseStoredLegalOperator({
      operatorName: "Erika Mustermann und Max Mustermann GbR",
      policyVersion: "2099-01-01",
    });
    expect(newer?.policyVersion).toBe("2099-01-01");
  });

  it("strips example phone and VAT from stored payloads", () => {
    const parsed = parseStoredLegalOperator({
      operatorName: "Erika Mustermann und Max Mustermann GbR",
      phone: "+49 69 9000 9000",
      vatId: "DE999999999",
    });
    expect(parsed?.phone).toBeNull();
    expect(parsed?.vatId).toBeNull();
  });
});
