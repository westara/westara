import { WESTARA_EMAIL_LAYOUT } from "@captain/brand-shared";
import { describe, expect, it } from "vitest";

import { buildAlertEmailCopy } from "./alert-email-shared";

const ORIGIN = "https://app.westara.io";

describe("buildAlertEmailCopy", () => {
  it("pluralizes subject, lists observed vs threshold, and uses the lockup", () => {
    const copy = buildAlertEmailCopy({
      triggered: [
        {
          symbol: "AAPL",
          alertType: "price_above",
          threshold: 200,
          observed: 214.5,
        },
        {
          symbol: null,
          alertType: "aum_change",
          threshold: 5,
          observed: 6.2,
        },
      ],
      assetOrigin: ORIGIN,
      radarUrl: `${ORIGIN}/radar`,
    });
    expect(copy.subject).toBe("2 Westara alerts triggered");
    expect(copy.text).toContain("AAPL Price above: observed 214.50");
    expect(copy.text).toContain("AUM change %: observed 6.20 (threshold 5.00)");
    expect(copy.html).toContain("westara-mark-128");
    expect(copy.html).toContain(WESTARA_EMAIL_LAYOUT.cta);
    expect(copy.html).toContain("/radar");
    expect(copy.html).toContain("AAPL");
    expect(copy.html).toContain("Price above");
    expect(copy.html).toContain("observed 214.50");
  });

  it("uses singular subject for one alert", () => {
    const copy = buildAlertEmailCopy({
      triggered: [
        {
          symbol: "BTC",
          alertType: "price_below",
          threshold: 90_000,
          observed: 87_420,
        },
      ],
      assetOrigin: ORIGIN,
      radarUrl: `${ORIGIN}/radar`,
    });
    expect(copy.subject).toBe("A Westara alert triggered");
  });

  it("escapes symbol text in HTML", () => {
    const copy = buildAlertEmailCopy({
      triggered: [
        {
          symbol: "AA<script>",
          alertType: "price_above",
          threshold: 1,
          observed: 2,
        },
      ],
      assetOrigin: ORIGIN,
      radarUrl: `${ORIGIN}/radar`,
    });
    expect(copy.html).toContain("AA&lt;script&gt;");
    expect(copy.html).not.toContain("<script>");
  });
});
