/**
 * @vitest-environment happy-dom
 */
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({
  pathname: "/bridge/household",
  search: "person=me",
}));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onPointerDown: _onPointerDown,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    onPointerDown?: unknown;
  }) => createElement("a", { href, ...rest }, children),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("@/hooks/use-captain-nav", () => ({
  useCaptainNav: () => ({
    captainMobileNav: [
      { href: "/bridge", label: "Übersicht", icon: () => null },
      { href: "/accounts", label: "Konten", icon: () => null },
    ],
  }),
}));

import { CaptainMobileNav } from "@/components/captain/captain-mobile-nav";
import { writeBridgeHomeCookie } from "@/lib/captain/bridge/bridge-home-client";
import {
  BRIDGE_HOME_LAST_COOKIE,
  BRIDGE_HOME_PIN_COOKIE,
} from "@/lib/captain/bridge/bridge-home-shared";
import { CaptainFocusProvider } from "@/providers/captain-focus-provider";

let host: HTMLElement;
let root: Root;

function clearCookies() {
  for (const name of [BRIDGE_HOME_LAST_COOKIE, BRIDGE_HOME_PIN_COOKIE]) {
    // biome-ignore lint/suspicious/noDocumentCookie: test reset of device cookies
    document.cookie = `${name}=; path=/; max-age=0`;
  }
}

function tab(label: string): HTMLAnchorElement {
  const link = [...host.querySelectorAll("a")].find(
    (a) => a.textContent === label,
  );
  if (!link) throw new Error(`no tab ${label}`);
  return link;
}

function render(focus = "unified") {
  act(() => {
    root.render(
      <CaptainFocusProvider initialFocus={focus}>
        <CaptainMobileNav />
      </CaptainFocusProvider>,
    );
  });
}

beforeEach(() => {
  clearCookies();
  nav.pathname = "/bridge/household";
  nav.search = "person=me";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  clearCookies();
});

describe("phone Übersicht tab (2026-12-22)", () => {
  it("links straight to the dashboard /bridge would open, keeping ?person=", () => {
    writeBridgeHomeCookie(BRIDGE_HOME_LAST_COOKIE, "household");
    render();
    expect(tab("Übersicht").getAttribute("href")).toBe(
      "/bridge/household?person=me",
    );
    expect(tab("Konten").getAttribute("href")).toBe("/accounts");
  });

  it("stays the active tab on both dashboards", () => {
    for (const pathname of ["/bridge/wealth", "/bridge/household"]) {
      nav.pathname = pathname;
      render();
      expect(tab("Übersicht").getAttribute("aria-current"), pathname).toBe(
        "page",
      );
      expect(tab("Konten").getAttribute("aria-current")).toBeNull();
    }
  });

  it("follows a start page pinned on this device without a reload", () => {
    writeBridgeHomeCookie(BRIDGE_HOME_LAST_COOKIE, "household");
    render();
    act(() => writeBridgeHomeCookie(BRIDGE_HOME_PIN_COOKIE, "wealth"));
    expect(tab("Übersicht").getAttribute("href")).toBe(
      "/bridge/wealth?person=me",
    );
  });

  it("household focus has one dashboard: Haushalt, whatever the cookies", () => {
    writeBridgeHomeCookie(BRIDGE_HOME_PIN_COOKIE, "wealth");
    nav.search = "";
    render("household");
    expect(tab("Übersicht").getAttribute("href")).toBe("/bridge/household");
  });

  it("server render keeps /bridge until the browser can read the device choice", () => {
    writeBridgeHomeCookie(BRIDGE_HOME_LAST_COOKIE, "household");
    const html = renderToString(
      <CaptainFocusProvider initialFocus="unified">
        <CaptainMobileNav />
      </CaptainFocusProvider>,
    );
    expect(html).toContain('href="/bridge?person=me"');
  });
});
