import { describe, expect, it } from "vitest";

import {
  ALERT_EMAIL_COPY,
  alertEmailTypeLabel,
} from "@/lib/captain/alerts/alert-email-copy-shared";
import {
  expectCopyParity,
  expectFormalEsIt,
} from "@/lib/email/email-copy-parity-test-helpers";

describe("alert email copy", () => {
  it("has every key in every locale with matching placeholders", () => {
    expectCopyParity(ALERT_EMAIL_COPY);
  });

  it("uses formal address in ES and IT", () => {
    expectFormalEsIt(ALERT_EMAIL_COPY);
  });

  it("keeps Radar and Westara untranslated in every CTA and subject", () => {
    for (const pack of Object.values(ALERT_EMAIL_COPY)) {
      expect(pack.cta).toContain("Radar");
      expect(pack.subjectOne).toContain("Westara");
      expect(pack.subjectMany).toContain("Westara");
    }
  });

  it("keeps the English labels and falls back to the raw type", () => {
    expect(alertEmailTypeLabel("en", "aum_change")).toBe("AUM change %");
    expect(alertEmailTypeLabel("de", "price_above")).toBe("Preis über");
    expect(alertEmailTypeLabel("en", "custom_rule" as "price_above")).toBe(
      "custom_rule",
    );
  });
});
