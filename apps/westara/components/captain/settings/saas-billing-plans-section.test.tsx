import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BillingIntervalToggle } from "@/components/captain/settings/saas-billing-plans-section";

describe("BillingIntervalToggle", () => {
  it("is a radiogroup with radio options and no aria-pressed", () => {
    const html = renderToStaticMarkup(
      createElement(BillingIntervalToggle, {
        value: "year",
        monthlyLabel: "Monatlich",
        yearlyLabel: "Jährlich",
        yearlySaveLabel: "Spare 36 %",
        groupLabel: "Zahlweise",
        onChange: () => {},
      }),
    );
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-label="Zahlweise"');
    expect(html.match(/role="radio"/g)?.length).toBe(2);
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-checked="false"');
    expect(html).not.toContain("aria-pressed");
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain("Jährlich");
    expect(html).toContain("Monatlich");
    expect(html).toContain("Spare 36 %");
    expect(html).toContain("billing-interval-toggle__save");
  });
});
