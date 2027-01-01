/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children?: ReactNode;
  }) => createElement("a", { href, ...rest }, children),
}));

import { BridgeCategorySpendCard } from "@/components/captain/bridge/bridge-category-spend-card";
import { bridgeCategorySpend } from "@/lib/captain/bridge/bridge-category-plan-shared";
import de from "@/messages/de.json";

let root: Root;
let host: HTMLDivElement;

const spend = bridgeCategorySpend(
  [
    ["Rent", 1180],
    ["Groceries", 590],
    ["A", 50],
    ["B", 40],
    ["C", 30],
    ["D", 20],
    ["E", 10],
    ["Other", 63.25],
  ].map(([category, actual]) => ({
    category: String(category),
    actual: Number(actual),
    planned: 0,
  })),
);

const show = (amountsHidden: boolean) => {
  if (!spend) throw new Error("no spending");
  return act(async () =>
    root.render(
      <NextIntlClientProvider
        locale="de"
        timeZone="Europe/Berlin"
        messages={de}
      >
        <BridgeCategorySpendCard
          spend={spend}
          categoryLabel={(category) => `Kategorie ${category}`}
          rowHref={(category) => `/spend?category=${category ?? "alle"}`}
          amountsHidden={amountsHidden}
        />
      </NextIntlClientProvider>,
    ),
  );
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("BridgeCategorySpendCard", () => {
  it("opens the bookings behind every line", async () => {
    await show(false);
    const links = [...host.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/spend?category=Rent",
      "/spend?category=Groceries",
      "/spend?category=A",
      "/spend?category=B",
      "/spend?category=C",
      "/spend?category=alle",
      "/spend?category=Other",
    ]);
    expect(links[5].textContent).toContain("2 Kategorien");
    const bars = [
      ...host.querySelectorAll<HTMLElement>(
        ".bridge-category-spend__bar > span",
      ),
    ].map((bar) => bar.style.inlineSize);
    expect(bars.slice(0, 2)).toEqual(["100%", "50%"]);
  });

  it("shows neither amounts nor bars while amounts are hidden", async () => {
    await show(true);
    expect(host.querySelector(".bridge-category-spend__bar")).toBeNull();
    expect(host.textContent).not.toMatch(/\d,\d\d/);
    expect(host.textContent).toContain("Kategorie Rent");
  });

  it("omits the 100% comparison bar when only a single category is present", async () => {
    const single = bridgeCategorySpend([
      { category: "Insurance", actual: 456, planned: 0 },
    ]);
    if (!single) throw new Error("expected spend");
    await act(async () =>
      root.render(
        <NextIntlClientProvider
          locale="de"
          timeZone="Europe/Berlin"
          messages={de}
        >
          <BridgeCategorySpendCard
            spend={single}
            categoryLabel={(category) => `Kategorie ${category}`}
            rowHref={(category) => `/spend?category=${category ?? "alle"}`}
            amountsHidden={false}
          />
        </NextIntlClientProvider>,
      ),
    );
    expect(host.textContent).toContain("Kategorie Insurance");
    expect(host.querySelector(".bridge-category-spend__bar")).toBeNull();
  });
});
