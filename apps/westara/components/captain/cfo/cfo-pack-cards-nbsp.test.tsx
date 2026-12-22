/** @vitest-environment happy-dom */
import { NextIntlClientProvider } from "next-intl";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CaptainProgress } from "@/components/captain/captain-progress";
import {
  CfoPackCards,
  type CfoPackCardsCopy,
  CfoPackTopSpendCard,
} from "@/components/captain/cfo/cfo-pack-cards";
import type { CfoPackOutput } from "@/lib/captain/ai/cfo-pack-shared";
import de from "@/messages/de.json";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children?: ReactNode;
  }) => createElement("a", { href, ...props }, children),
}));

// Explain link needs entitlements; not part of the number format under test.
vi.mock("@/components/captain/explain-number-link", () => ({
  ExplainNumberLink: () => null,
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const NBSP = "\u00a0";
const roots: Root[] = [];

const COPY: CfoPackCardsCopy = {
  runway: "Reichweite",
  runwayHint: "bei aktuellem Ausgeben",
  runwayUnit: "Monate",
  runwayEmpty: "—",
  savings: "Sparquote",
  savingsWindow30: (value) => `30 T ${value}`,
  savingsWindow365: (value) => `365 T ${value}`,
  gravity: "Top-Ausgabe",
  need90Days: "Braucht 90 Tage",
  categorizeFirst: "Erst kategorisieren",
  categoryLabel: (category) =>
    ({ Rent: "Miete", Groceries: "Lebensmittel", Travel: "Reisen" })[
      category
    ] ?? category,
};

/** Haushalts-Geldfluss shape from the review read (27,6 % Miete …). */
const PACK = {
  asOf: "2026-11-19",
  cashOnHand: 12000,
  runwayMonths: 4.2,
  burn: 2850,
  income90: 9000,
  consumption90: 9045,
  savingsRate: { d30: -0.5, d90: -0.5, d365: 3.2 },
  categoryGravity: [
    { category: "Rent", weightPct: 27.6, variance: 0 },
    { category: "Groceries", weightPct: 22.2, variance: 0 },
    { category: "Travel", weightPct: 10.7, variance: 0 },
  ],
  incomeMix: [],
  spike5: [],
  newRecurring: [],
  citations: [],
  emptyReason: null,
} as unknown as CfoPackOutput;

function mount(node: ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale="de"
        messages={de}
        timeZone="Europe/Berlin"
      >
        {node}
      </NextIntlClientProvider>,
    ),
  );
  return host;
}

/** Visible text plus every aria-label / title / sr-only string. */
function everything(host: HTMLElement): string {
  const attrs = [...host.querySelectorAll("[aria-label],[title]")].flatMap(
    (el) => [
      el.getAttribute("aria-label") ?? "",
      el.getAttribute("title") ?? "",
    ],
  );
  return [host.textContent ?? "", ...attrs].join(" | ");
}

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  document.body.innerHTML = "";
});

describe("Haushalts-Geldfluss: de % keeps U+00A0", () => {
  it("top spend headline and companion links have no digit glued to %", () => {
    const host = mount(
      <CfoPackTopSpendCard
        copy={COPY}
        category="Rent"
        year={2026}
        month={11}
        pack={PACK}
        href="/budget?category=Rent"
        companionHref={(category) => `/budget?category=${category}`}
      />,
    );
    const text = everything(host);
    expect(text).not.toMatch(/\d%/);
    expect(text).toContain(`27,6${NBSP}%`);
    expect(text).toContain(`22,2${NBSP}%`);
    expect(text).toContain(`10,7${NBSP}%`);
  });

  it("Übersicht KPI cards (Reichweite, Sparquote) have no glued % in text or sr", () => {
    const host = mount(
      <CfoPackCards pack={PACK} copy={COPY} variant="bridge" />,
    );
    const text = everything(host);
    expect(text).not.toMatch(/\d%/);
    // Savings sr text: Intl rate with the optical minus and U+00A0.
    expect(text).toMatch(/−\u2060?0,5\u00a0%/);
  });

  it("tracking completeness bar on Übersicht shows 73 % (Intl), not 73%", () => {
    const host = mount(
      <CaptainProgress value={73} showValue formatLocale="de-DE" />,
    );
    expect(host.textContent).toContain(`73${NBSP}%`);
    expect(host.textContent).not.toMatch(/\d%/);
  });
});
