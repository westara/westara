import { describe, expect, it } from "vitest";

import { BTCPAY_RENEWAL_EMAIL_COPY } from "@/lib/billing/btcpay-renewal-email-copy-shared";
import {
  expectCopyParity,
  expectFormalEsIt,
} from "@/lib/email/email-copy-parity-test-helpers";

describe("btcpay renewal email copy", () => {
  it("has every key in every locale with matching placeholders", () => {
    expectCopyParity(BTCPAY_RENEWAL_EMAIL_COPY);
  });

  it("uses formal address in ES and IT", () => {
    expectFormalEsIt(BTCPAY_RENEWAL_EMAIL_COPY);
  });

  it("names Bitcoin and Lightning on every CTA and never says Free in DE", () => {
    for (const pack of Object.values(BTCPAY_RENEWAL_EMAIL_COPY)) {
      expect(pack.cta).toContain("Bitcoin");
      expect(pack.cta).toContain("Lightning");
    }
    expect(JSON.stringify(BTCPAY_RENEWAL_EMAIL_COPY.de)).not.toMatch(/Free/);
  });
});
