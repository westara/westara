import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  FleetInvestingPrinciplesBody,
  FleetInvestingPrinciplesStrip,
} from "@/components/captain/fleet/fleet-investing-principles-strip";
import { Sheet } from "@/components/ui/sheet";
import {
  INVESTING_PRINCIPLES_BARE_POSTER_FOOTER,
  INVESTING_PRINCIPLES_DE,
  INVESTING_PRINCIPLES_PRODUCT_NAME,
} from "@/lib/captain/fleet/investing-principles-shared";

function renderDe(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale="de"
      messages={{ fleet: { investingPrinciples: INVESTING_PRINCIPLES_DE } }}
      timeZone="Europe/Berlin"
    >
      {node}
    </NextIntlClientProvider>,
  );
}

describe("FleetInvestingPrinciplesStrip", () => {
  it("shows the quiet entry, the hint, and the product name", () => {
    const html = renderDe(<FleetInvestingPrinciplesStrip />);
    expect(html).toContain("Anlegerprinzipien");
    expect(html).toContain("Zehn Regeln für den langen Horizont");
    expect(html).toContain(INVESTING_PRINCIPLES_PRODUCT_NAME);
    expect(html).toContain('data-testid="fleet-investing-principles"');
    expect(html).not.toContain(INVESTING_PRINCIPLES_DE.credit);
    expect(html).not.toContain("29,2 %");
  });

  it("renders rules I–X plus the full credit and one disclaimer", () => {
    const html = renderDe(
      <Sheet open>
        <FleetInvestingPrinciplesBody />
      </Sheet>,
    );
    expect(html).toContain("Prinzipien langfristigen Investierens");
    expect(html).toContain("Nach Peter Lynch");
    for (const rule of Object.values(INVESTING_PRINCIPLES_DE.rules)) {
      expect(html).toContain(rule.title);
      expect(html).toContain(rule.oneLiner);
    }
    expect(html).toContain(INVESTING_PRINCIPLES_DE.credit);
    expect(html).toContain(INVESTING_PRINCIPLES_DE.disclaimer);
    expect(html).not.toContain(INVESTING_PRINCIPLES_DE.creditShort);
    expect(html).not.toContain(INVESTING_PRINCIPLES_BARE_POSTER_FOOTER);
    expect(html.toLowerCase()).not.toContain("bist du diversifiziert");
    const disclaimerCount =
      html.split(INVESTING_PRINCIPLES_DE.disclaimer).length - 1;
    expect(disclaimerCount).toBe(1);
  });
});
