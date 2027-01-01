/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { echo } = vi.hoisted(() => ({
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
});

function render(props: Parameters<typeof FleetEmptyState>[0]) {
  act(() => {
    root?.render(createElement(FleetEmptyState, props));
  });
  return host as HTMLDivElement;
}

describe("FleetEmptyState on Vermögen", () => {
  const hrefs = (view: HTMLElement) =>
    [...view.querySelectorAll("a")].map((a) => a.getAttribute("href"));

  it("offers the broker file once a depot exists", () => {
    const view = render({ variant: "bridge", hasPortfolioAccount: true });
    expect(view.textContent).toContain("emptyCtaImport");
    expect(hrefs(view)).toContain("/import");
  });

  it("asks for the depot first without one", () => {
    const view = render({ variant: "bridge", hasPortfolioAccount: false });
    expect(view.textContent).toContain("onboardingSetupPortfolioCta");
    expect(view.textContent).not.toContain("emptyCtaLogbook");
  });
});
