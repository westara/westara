/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { focus, echo } = vi.hoisted(() => ({
  focus: { value: "household" as "household" | "unified" | "portfolio" },
  /** Copy hooks echo the key, so the test reads which line is shown. */
  echo: () =>
    new Proxy({}, { get: (_target, key) => String(key) }) as Record<
      string,
      string
    >,
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));
vi.mock("@/providers/captain-focus-provider", () => ({
  useCaptainFocus: () => ({ focus: focus.value }),
}));
vi.mock("@/hooks/use-family-wealth-copy", () => ({
  useFamilyWealthCopy: echo,
}));
vi.mock("@/hooks/use-fleet-copy", () => ({ useFleetCopy: echo }));
vi.mock("@/components/captain/intro-scene/intro-scene", () => ({
  IntroScene: () => null,
}));

import { FleetEmptyState } from "./fleet-empty-state";

let root: Root | null = null;
let host: HTMLDivElement | null = null;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  focus.value = "household";
});

function render(props: Parameters<typeof FleetEmptyState>[0]) {
  act(() => {
    root?.render(createElement(FleetEmptyState, props));
  });
  return host as HTMLDivElement;
}

describe("FleetEmptyState on Vermögen in household focus (2026-12-22)", () => {
  it("offers the accounts Vermögen adds up, not Haushalt's first expense", () => {
    const view = render({ variant: "bridge", hasPortfolioAccount: false });
    const text = view.textContent ?? "";
    expect(text).toContain("bridgeEmptyTitleWealthHousehold");
    expect(text).toContain("bridgeEmptyWealthAccountsCta");
    expect(text).not.toContain("bridgeEmptyTitleHousehold");
    const hrefs = [...view.querySelectorAll("a")].map((a) =>
      a.getAttribute("href"),
    );
    expect(hrefs).toEqual(["/accounts", "/bridge/household"]);
  });

  it("keeps the investment steps outside household focus", () => {
    focus.value = "unified";
    const view = render({ variant: "bridge", hasPortfolioAccount: true });
    const text = view.textContent ?? "";
    expect(text).not.toContain("bridgeEmptyTitleWealthHousehold");
    expect(text).toContain("emptyCtaImport");
  });
});
