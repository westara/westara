import { describe, expect, it } from "vitest";

import {
  positionChartEventLine,
  positionChartMarkAria,
} from "@/lib/captain/fleet/fleet-position-chart-overlay-copy-shared";
import { createTestNamespaceTranslator } from "@/lib/captain/i18n/test-namespace-translator-shared";
import de from "@/messages/de.json";
import en from "@/messages/en.json";

function fleetT(locale: "en" | "de") {
  const root = locale === "en" ? en.fleet : de.fleet;
  return createTestNamespaceTranslator(root as Record<string, unknown>);
}

describe("positionChartEventLine", () => {
  it("builds a mid-dot EN line with fill price", () => {
    const t = fleetT("en");
    expect(
      positionChartEventLine(t, {
        typeLabel: "Buy",
        quantity: "12",
        price: "14,20 €",
      }),
    ).toBe("Buy · 12 · 14,20 €");
  });

  it("omits price when the fill is missing", () => {
    const t = fleetT("de");
    expect(
      positionChartEventLine(t, {
        typeLabel: "Aktiensplit",
        quantity: "2",
        price: null,
      }),
    ).toBe("Aktiensplit · 2");
  });
});

describe("positionChartMarkAria", () => {
  it("keeps EN/DE aria without a trailing period", () => {
    expect(
      positionChartMarkAria(fleetT("en"), {
        typeLabel: "Buy",
        date: "23.06.2026",
      }),
    ).toBe("Buy on 23.06.2026");
    expect(
      positionChartMarkAria(fleetT("de"), {
        typeLabel: "Kauf",
        date: "23.06.2026",
      }),
    ).toBe("Kauf am 23.06.2026");
  });
});
