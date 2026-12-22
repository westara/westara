/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const state = vi.hoisted(() => ({
  open: [] as { id: string }[],
  inbox: [{ id: "fact-1" }] as { id: string }[],
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/bridge",
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("@/hooks/use-overview-insights", () => ({
  useOverviewInsights: () => ({
    view: { open: state.open, inbox: state.inbox },
    payload: null,
    states: new Map(),
    hide: () => {},
  }),
}));

import { DropdownMenu } from "@/components/ui/dropdown-menu";

import {
  isOverviewInsightsBellRoute,
  OverviewInsightsMenuRow,
  OverviewInsightsPhoneInboxHost,
} from "./overview-insights-bell";

let root: Root | null = null;
let host: HTMLDivElement | null = null;

beforeEach(() => {
  state.open = [];
  state.inbox = [{ id: "fact-1" }];
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(max-width: 639px)",
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  }));
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.unstubAllGlobals();
});

describe("phone Hinweise menu", () => {
  it("stays available after the last card fact moves into the inbox", () => {
    act(() => {
      root?.render(
        createElement(
          OverviewInsightsPhoneInboxHost,
          null,
          createElement(
            DropdownMenu,
            null,
            createElement(OverviewInsightsMenuRow),
          ),
        ),
      );
    });
    expect(
      host?.querySelector('[data-testid="captain-bar-overflow-hinweise"]'),
    ).not.toBeNull();
  });
});

describe("bell route (2026-12-21)", () => {
  it("shows on both Übersicht dashboards, which /bridge now opens", () => {
    expect(isOverviewInsightsBellRoute("/bridge/wealth")).toBe(true);
    expect(isOverviewInsightsBellRoute("/bridge/household")).toBe(true);
    expect(isOverviewInsightsBellRoute("/bridge")).toBe(true);
    expect(isOverviewInsightsBellRoute("/accounts")).toBe(false);
    expect(isOverviewInsightsBellRoute("/bridge/wealth/extra")).toBe(false);
    expect(isOverviewInsightsBellRoute(null)).toBe(false);
  });
});
