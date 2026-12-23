import { WESTARA_EMAIL_LAYOUT } from "@captain/brand-shared";
import { describe, expect, it } from "vitest";

import {
  buildBtcpayRenewalEmailCopy,
  formatRenewalPeriodLabel,
} from "./btcpay-renewal-email-shared";

describe("buildBtcpayRenewalEmailCopy", () => {
  it("uses the lockup and gold CTA and escapes period plus URLs", () => {
    const copy = buildBtcpayRenewalEmailCopy({
      assetOrigin: "https://app.westara.io",
      periodLabel: "soon <script>",
      invoiceUrl:
        "https://app.westara.io/settings/billing/bitcoin?invoice=inv_1",
      hostedInvoiceUrl: "https://pay.example/invoice?a=1&b=2",
      billingUrl: "https://app.westara.io/settings/billing",
    });
    expect(copy.subject).toMatch(/Bitcoin/i);
    expect(copy.html).toContain("westara-mark-128");
    expect(copy.html).toContain(WESTARA_EMAIL_LAYOUT.cta);
    expect(copy.html).toContain("Pay with Bitcoin / Lightning");
    expect(copy.html).toContain("soon &lt;script&gt;");
    expect(copy.html).not.toContain("<script>");
    expect(copy.html).toContain(
      "https://app.westara.io/settings/billing/bitcoin?invoice=inv_1",
    );
    expect(copy.text).toContain(
      "https://app.westara.io/settings/billing/bitcoin?invoice=inv_1",
    );
    expect(copy.text).toContain("https://pay.example/invoice?a=1&b=2");
  });

  it("formats ISO period dates for the inbox", () => {
    expect(formatRenewalPeriodLabel("2026-09-01")).toBe("1 Sept 2026");
    expect(formatRenewalPeriodLabel("soon")).toBe("soon");
  });
});
