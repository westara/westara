/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import {
  CAPTAIN_TOAST_BANNER_HEIGHT_VAR,
  CAPTAIN_TOAST_MOBILE_TOP_OFFSET,
  CAPTAIN_TOAST_SHEET_TOP_VAR,
  CAPTAIN_TOAST_TOP_OFFSET,
  captainToastBannerHeight,
  captainToastSheetTop,
} from "@/lib/captain/toast/captain-toast-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/providers/captain-theme-context", () => ({
  useCaptainThemeContext: () => ({ resolvedTheme: "light" }),
}));

let host: HTMLDivElement;
let root: Root | null;
let mobile: boolean;

function box(el: Element, top: number, height: number, width = 375) {
  Object.defineProperty(el, "offsetHeight", {
    configurable: true,
    value: height,
  });
  Object.defineProperty(el, "getBoundingClientRect", {
    configurable: true,
    value: () => ({
      x: 0,
      y: top,
      top,
      bottom: top + height,
      left: 0,
      right: width,
      width,
      height,
      toJSON: () => ({}),
    }),
  });
}

function add(html: string, top: number, height: number) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const el = template.content.firstElementChild as HTMLElement;
  document.body.append(el);
  box(el, top, height);
  return el;
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => window.setTimeout(resolve, 40));
  });
}

beforeEach(() => {
  mobile = true;
  host = document.body.appendChild(document.createElement("div"));
  root = null;
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("min-width")
      ? !mobile
      : query.includes("max-width")
        ? mobile
        : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
});

afterEach(async () => {
  if (root) {
    const current = root;
    await act(async () => current.unmount());
  }
  document.body.replaceChildren();
  document.documentElement.removeAttribute("style");
  vi.unstubAllGlobals();
});

describe("toast offset with banners", () => {
  it("includes the banner height on desktop and clears sheet handles on phone", () => {
    expect(CAPTAIN_TOAST_TOP_OFFSET).toContain(
      "var(--captain-toast-banner-height, 0px)",
    );
    expect(CAPTAIN_TOAST_MOBILE_TOP_OFFSET).toBe(
      "max(" +
        CAPTAIN_TOAST_TOP_OFFSET +
        ", var(--captain-toast-sheet-top, 0px))",
    );
  });

  it("measures every banner above the header and ignores other notices", () => {
    expect(captainToastBannerHeight(document)).toBe(0);
    const demo = add("<div data-captain-toast-banner></div>", 0, 35);
    const selfHosted = add("<div data-captain-toast-banner></div>", 35, 48.4);
    add('<main><div role="status">Other notice</div></main>', 200, 60);
    expect(captainToastBannerHeight(document)).toBe(84);
    demo.remove();
    expect(captainToastBannerHeight(document)).toBe(49);
    selfHosted.remove();
    expect(captainToastBannerHeight(document)).toBe(0);
  });

  it.each([true, false])(
    "updates the toaster when banners appear and disappear (mobile: %s)",
    async (isMobile) => {
      mobile = isMobile;
      const banner = add("<div data-captain-toast-banner></div>", 0, 35);
      root = createRoot(host);
      await act(async () => root?.render(<Toaster />));
      const style = document.documentElement.style;
      expect(style.getPropertyValue(CAPTAIN_TOAST_BANNER_HEIGHT_VAR)).toBe(
        "35px",
      );

      banner.remove();
      await settle();
      expect(style.getPropertyValue(CAPTAIN_TOAST_BANNER_HEIGHT_VAR)).toBe(
        "0px",
      );

      add("<div data-captain-toast-banner></div>", 0, 52);
      await settle();
      expect(style.getPropertyValue(CAPTAIN_TOAST_BANNER_HEIGHT_VAR)).toBe(
        "52px",
      );
    },
  );
});

describe("phone toast and sheet grab handle", () => {
  function sheet(top: number, height: number) {
    const el = add(
      '<div data-slot="sheet-content" data-side="bottom"><div class="captain-sheet-grabber"></div></div>',
      top,
      height,
    );
    box(el.firstElementChild as Element, top + 1, 24);
    return el;
  }

  it("places the toast 8 px below the handle of a tall sheet", async () => {
    add('<header class="captain-bar"></header>', 35, 64);
    add("<div data-captain-toast-banner></div>", 0, 35);
    const el = sheet(95, 749);
    root = createRoot(host);
    await act(async () => root?.render(<Toaster />));
    const style = document.documentElement.style;
    expect(style.getPropertyValue(CAPTAIN_TOAST_SHEET_TOP_VAR)).toBe("128px");

    el.setAttribute("data-ending-style", "");
    await settle();
    expect(style.getPropertyValue(CAPTAIN_TOAST_SHEET_TOP_VAR)).toBe("0px");
  });

  it("leaves the default position for a short sheet or a hidden handle", () => {
    add('<header class="captain-bar"></header>', 0, 64);
    const short = sheet(500, 344);
    expect(captainToastSheetTop(document, 0)).toBe(0);
    short.remove();

    const tall = sheet(60, 784);
    expect(captainToastSheetTop(document, 0)).toBe(93);
    box(tall.firstElementChild as Element, 61, 0);
    expect(captainToastSheetTop(document, 0)).toBe(0);
  });

  it("uses the resting position while a bottom sheet slides in", () => {
    add('<header class="captain-bar"></header>', 0, 64);
    Object.defineProperty(document.documentElement, "clientHeight", {
      configurable: true,
      value: 844,
    });
    const el = sheet(60, 784);
    el.style.position = "fixed";
    el.style.bottom = "0px";
    box(el, 500, 784);
    box(el.firstElementChild as Element, 501, 24);
    expect(captainToastSheetTop(document, 0)).toBe(93);
  });
});
