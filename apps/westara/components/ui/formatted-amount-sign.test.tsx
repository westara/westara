import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FormattedAmount } from "@/components/ui/formatted-amount";

const html = (text: string) =>
  renderToStaticMarkup(createElement(FormattedAmount, { text }));

describe("FormattedAmount sign before the currency (English)", () => {
  it("draws the minus as a sign, not as part of the currency", () => {
    const out = html("\u2212\u2060€7,041.38");
    expect(out).toContain('<span class="captain-amount-sign">\u2212</span>');
    expect(out).toContain('<span class="captain-amount-copy">€</span>');
    // Screen readers still hear the amount as written.
    expect(out).toContain('<span class="sr-only">\u2212\u2060€7,041.38</span>');
  });

  it("keeps an unsigned currency and suffix amounts as they are", () => {
    expect(html("€7,041.38")).not.toContain("captain-amount-sign");
    expect(html("\u22127.041,38\u00a0€")).toContain("captain-amount-sign");
  });
});
