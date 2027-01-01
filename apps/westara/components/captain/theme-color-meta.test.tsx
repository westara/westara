/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CaptainThemeColorMeta,
  syncCaptainThemeColorMeta,
} from "@/components/captain/theme-color-meta";
import { applyAppThemePalette } from "@/lib/captain/theme/app-palette-client";
import {
  CAPTAIN_THEME_COLOR_META_ATTR,
  CAPTAIN_THEME_COLORS,
} from "@/lib/captain/theme/theme-color-shared";
import type { CaptainResolvedTheme } from "@/lib/captain/theme/theme-preference-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let mockThemeState: {
  resolvedTheme: CaptainResolvedTheme;
  mounted: boolean;
} = {
  resolvedTheme: "dark",
  mounted: true,
};

vi.mock("@/providers/captain-theme-context", () => ({
  useCaptainThemeContext: () => ({
    preference: mockThemeState.resolvedTheme,
    resolvedTheme: mockThemeState.resolvedTheme,
    mounted: mockThemeState.mounted,
    setTheme: vi.fn(),
  }),
}));

let host: HTMLDivElement;
let root: Root;

function clearHeadThemeColorMetas() {
  for (const node of document.head.querySelectorAll(
    'meta[name="theme-color"]',
  )) {
    node.remove();
  }
}

function addSsrMediaMeta(media: string, color: string): HTMLMetaElement {
  const meta = document.createElement("meta");
  meta.name = "theme-color";
  meta.media = media;
  meta.content = color;
  document.head.appendChild(meta);
  return meta;
}

beforeEach(() => {
  clearHeadThemeColorMetas();
  mockThemeState = { resolvedTheme: "dark", mounted: true };
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  clearHeadThemeColorMetas();
});

describe("syncCaptainThemeColorMeta", () => {
  it("inserts an unconditional meta before SSR media tags without mutating or removing them", () => {
    const ssrLight = addSsrMediaMeta(
      "(prefers-color-scheme: light)",
      CAPTAIN_THEME_COLORS.espresso.light,
    );
    const ssrDark = addSsrMediaMeta(
      "(prefers-color-scheme: dark)",
      CAPTAIN_THEME_COLORS.espresso.dark,
    );

    const inserted = syncCaptainThemeColorMeta(document, "dark", "espresso");
    const metas = Array.from(
      document.head.querySelectorAll<HTMLMetaElement>(
        'meta[name="theme-color"]',
      ),
    );

    expect(metas).toHaveLength(3);
    expect(metas[0]).toBe(inserted);
    expect(metas[0]?.content).toBe(CAPTAIN_THEME_COLORS.espresso.dark);
    expect(metas[0]?.hasAttribute("media")).toBe(false);
    expect(metas[0]?.getAttribute(CAPTAIN_THEME_COLOR_META_ATTR)).toBe("true");
    // SSR tags remain untouched so React/Next reconciliation never loses them.
    expect(metas[1]).toBe(ssrLight);
    expect(metas[2]).toBe(ssrDark);
  });

  it("replaces the managed meta node with a fresh element so Safari repaints", () => {
    addSsrMediaMeta(
      "(prefers-color-scheme: light)",
      CAPTAIN_THEME_COLORS.espresso.light,
    );

    const first = syncCaptainThemeColorMeta(document, "dark", "espresso");
    const second = syncCaptainThemeColorMeta(document, "light", "espresso");

    expect(second).not.toBe(first);
    expect(first?.isConnected).toBe(false);
    expect(second?.isConnected).toBe(true);
    expect(second?.content).toBe(CAPTAIN_THEME_COLORS.espresso.light);

    const managed = document.head.querySelectorAll(
      `meta[name="theme-color"][${CAPTAIN_THEME_COLOR_META_ATTR}="true"]`,
    );
    expect(managed).toHaveLength(1);
  });

  it("appends cleanly when no SSR theme-color meta exists yet", () => {
    const inserted = syncCaptainThemeColorMeta(document, "light", "espresso");
    expect(inserted?.content).toBe(CAPTAIN_THEME_COLORS.espresso.light);
    expect(document.head.querySelector('meta[name="theme-color"]')).toBe(
      inserted,
    );
  });
});

describe("CaptainThemeColorMeta", () => {
  it("does not inject before hydration mount finishes", async () => {
    mockThemeState = { resolvedTheme: "dark", mounted: false };
    await act(async () => {
      root.render(createElement(CaptainThemeColorMeta));
    });
    expect(
      document.head.querySelectorAll('meta[name="theme-color"]'),
    ).toHaveLength(0);
  });

  it("follows a palette change at once", async () => {
    await act(async () => {
      root.render(createElement(CaptainThemeColorMeta));
    });
    act(() => applyAppThemePalette("deep-ocean"));
    const content = () =>
      document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
        ?.content;
    expect(content()).toBe(CAPTAIN_THEME_COLORS["deep-ocean"].dark);
    act(() => applyAppThemePalette("espresso"));
    expect(content()).toBe(CAPTAIN_THEME_COLORS.espresso.dark);
  });

  it("updates the active meta when resolvedTheme toggles and cleans up on unmount", async () => {
    const ssrLight = addSsrMediaMeta(
      "(prefers-color-scheme: light)",
      CAPTAIN_THEME_COLORS.espresso.light,
    );

    mockThemeState = { resolvedTheme: "dark", mounted: true };
    await act(async () => {
      root.render(createElement(CaptainThemeColorMeta));
    });

    const firstMeta = document.head.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]',
    );
    expect(firstMeta?.content).toBe(CAPTAIN_THEME_COLORS.espresso.dark);

    mockThemeState = { resolvedTheme: "light", mounted: true };
    await act(async () => {
      root.render(createElement(CaptainThemeColorMeta));
    });

    const secondMeta = document.head.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]',
    );
    expect(secondMeta?.content).toBe(CAPTAIN_THEME_COLORS.espresso.light);
    expect(secondMeta).not.toBe(firstMeta);

    act(() => root.unmount());
    expect(
      document.head.querySelectorAll(
        `meta[name="theme-color"][${CAPTAIN_THEME_COLOR_META_ATTR}="true"]`,
      ),
    ).toHaveLength(0);
    expect(ssrLight.isConnected).toBe(true);
  });
});
