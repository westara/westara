/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { BridgeCategoryPlanCard } from "@/components/captain/bridge/bridge-category-plan-card";
import {
  BRIDGE_CATEGORY_VIEW_STORAGE_KEY,
  bridgeCategoryWatch,
} from "@/lib/captain/bridge/bridge-category-plan-shared";

const messages = JSON.parse(
  readFileSync(
    path.join(path.resolve(__dirname, "../../.."), "messages", "de.json"),
    "utf8",
  ),
);

const WATCH = bridgeCategoryWatch([
  { category: "Other", actual: 420, planned: 180 },
  { category: "Wohnen", actual: 1200, planned: 1200 },
  { category: "Lebensmittel", actual: 650, planned: 600 },
  { category: "Geschenke", actual: 80, planned: 0 },
  { category: "Freizeit", actual: 207, planned: 350 },
  { category: "Mobilität", actual: 100, planned: 160 },
]);

function render(amountsHidden = false): string {
  if (!WATCH) throw new Error("watch");
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="de" messages={messages} timeZone="UTC">
      <BridgeCategoryPlanCard
        watch={WATCH}
        categoryLabel={(category) => category}
        rowHref={(category) => `/budget/spend?category=${category}`}
        planHref="/budget?year=2026"
        amountsHidden={amountsHidden}
      />
    </NextIntlClientProvider>,
  );
}

function host(html: string): HTMLElement {
  const node = document.createElement("div");
  node.innerHTML = html;
  return node;
}

afterEach(() => {
  window.localStorage.removeItem(BRIDGE_CATEGORY_VIEW_STORAGE_KEY);
});

describe("Haushalt Kategorien as „Wo es klemmt“ (mockup G)", () => {
  it("turns spending without a category into one action line", () => {
    const todo = host(render()).querySelector(
      "[data-bridge-category-unassigned]",
    );
    expect(todo?.getAttribute("href")).toBe("/budget/spend?category=Other");
    expect(todo?.textContent).toContain("420,00");
    expect(todo?.textContent).toContain("noch ohne Kategorie");
    expect(todo?.textContent).toContain("Zuordnen");
  });

  it("gives only what is over plan a row, largest overspend first", () => {
    const node = host(render());
    const rows = [...node.querySelectorAll("ul.bridge-category-watch__rows a")];
    // Geschenke 80 € without a plan, Lebensmittel 50 € over; Wohnen at
    // plan and the rest within it get no row, „Other“ is the action line.
    expect(rows.map((row) => row.getAttribute("href"))).toEqual([
      "/budget/spend?category=Geschenke",
      "/budget/spend?category=Lebensmittel",
    ]);
    expect(rows[1]?.getAttribute("aria-label")?.replace(/\s/g, " ")).toBe(
      "Lebensmittel: 650,00 € ausgegeben, Plan 600,00 €, 50,00 € über Plan",
    );
    expect(rows[0]?.textContent).toContain("ohne Plan");
    expect(
      node.querySelector(".bridge-category-watch__count")?.textContent,
    ).toBe("2 über Plan");
  });

  it("folds everything within plan into one line with its room", () => {
    const summary = host(render()).querySelector(
      ".bridge-category-watch__summary",
    );
    // Wohnen 0, Freizeit 143, Mobilität 60 → 203 € room in three.
    expect(summary?.textContent).toContain("3 weitere im Plan");
    expect(
      summary?.querySelector(".bridge-category-watch__room")?.textContent,
    ).toContain("203,00");
    expect(summary?.querySelector("a")?.getAttribute("href")).toBe(
      "/budget?year=2026",
    );
  });

  it("hides figures when amounts are hidden", () => {
    const html = render(true);
    expect(html).not.toContain("650,00");
    expect(html).not.toContain("420,00");
    expect(html).not.toContain("203,00");
  });

  it("offers the deviation view behind the header toggle", () => {
    const toggle = host(render()).querySelector(
      ".bridge-category-watch__mode fieldset, .bridge-category-watch__mode [role='group'], .bridge-category-watch__mode",
    );
    expect(toggle?.textContent ?? toggle?.innerHTML).toBeTruthy();
    // Icon buttons: the words stay as spoken name and tooltip.
    const buttons = [
      ...host(render()).querySelectorAll(".bridge-category-watch__mode button"),
    ];
    expect(buttons.map((button) => button.textContent)).toEqual([
      "Tabelle",
      "Abweichung",
    ]);
  });
});
