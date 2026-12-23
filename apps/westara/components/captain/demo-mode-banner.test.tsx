/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { DemoModeBanner } from "@/components/captain/demo-mode-banner";
import enMessages from "@/messages/en.json";

vi.mock("next-intl", () => ({
  useTranslations: (ns?: string) => (key: string) => {
    if (ns === "demo" && key === "bannerLabel") {
      return enMessages.demo.bannerLabel;
    }
    return key;
  },
}));

const EXPECTED_DEMO_LABELS: Record<string, string> = {
  en: "Demo · Sample data",
  de: "Demo · Fiktive Daten",
  da: "Demo · Fiktive data",
  el: "Demo · Δείγμα δεδομένων",
  es: "Demo · Datos ficticios",
  fr: "Démo · Données fictives",
  it: "Demo · Dati fittizi",
  nl: "Demo · Fictieve gegevens",
  pl: "Demo · Dane przykładowe",
  pt: "Demo · Dados fictícios",
  ru: "Демо · Вымышленные данные",
};

describe("DemoModeBanner", () => {
  it("renders a persistent non-dismissible Gold Ink chip on SSR when demoHousehold is true", () => {
    const html = renderToString(
      createElement(DemoModeBanner, { demoHousehold: true }),
    );
    expect(html).toContain('data-testid="demo-mode-banner"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-label="Demo · Sample data"');
    expect(html).toContain("Demo · Sample data");
    expect(html).toContain("bg-[#F2E8D8]");
    expect(html).toContain("text-[#74560C]");
    expect(html).toContain("dark:bg-[#21170F]");
    expect(html).toContain("dark:text-[#E8D28A]");
    expect(html).not.toContain("<button");
  });

  it("renders nothing when demoHousehold is false or omitted", () => {
    expect(
      renderToString(createElement(DemoModeBanner, { demoHousehold: false })),
    ).toBe("");
    expect(renderToString(createElement(DemoModeBanner, {}))).toBe("");
  });

  it("provides the exact demo.bannerLabel copy across all 11 locales without em-dash", () => {
    const messagesDir = path.resolve(__dirname, "../../messages");
    for (const [locale, expected] of Object.entries(EXPECTED_DEMO_LABELS)) {
      const parsed = JSON.parse(
        readFileSync(path.join(messagesDir, `${locale}.json`), "utf8"),
      ) as { demo?: { bannerLabel?: string } };
      expect(parsed.demo?.bannerLabel, `locale ${locale}`).toBe(expected);
      expect(parsed.demo?.bannerLabel).not.toContain("—");
    }
  });
});
