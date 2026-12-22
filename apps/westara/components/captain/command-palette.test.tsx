/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  usePathname: () => "/bridge",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("next-intl", () => ({
  useLocale: () => "de",
  useTranslations: () => {
    const translate = (key: string) => key;
    return Object.assign(translate, { raw: (key: string) => key });
  },
}));

vi.mock("@/hooks/use-captain-nav", () => ({
  useCaptainNav: () => ({
    captainNavGroups: [
      {
        id: "reports",
        label: "Berichte",
        items: [
          { href: "/reports/closed", label: "Geschlossen", icon: () => null },
          { href: "/reports/open", label: "Offen", icon: () => null },
        ],
      },
    ],
    captainProfileMenuNavItems: [],
  }),
}));

vi.mock("@/hooks/use-help-faq", () => ({
  useHelpFaq: () => ({ sections: [] }),
}));

vi.mock("@/hooks/use-budget-copy", () => ({
  useBudgetCopy: () => ({ spendPage: { importBankCsv: "Import" } }),
}));

vi.mock("@/hooks/use-fleet-copy", () => ({
  useFleetCopy: () => ({
    scanNoFleetTitle: "No fleet",
    scanNoFleetDescription: "Add holdings",
  }),
}));

vi.mock("@/hooks/use-family-wealth-copy", () => ({
  useFamilyWealthCopy: () => ({ activationResumeCta: "Setup" }),
}));

vi.mock("@/hooks/use-shell-copy", () => ({
  useShellCopy: () => ({
    pwa: { installTitle: "Install", profile: { title: "App" } },
  }),
}));

const toastCaptainError = vi.hoisted(() => vi.fn());
const refreshFleet = vi.hoisted(() => vi.fn(async () => "skipped" as const));
const refreshBook = vi.hoisted(() => vi.fn(async () => undefined));
const hydrateDueSnapshot = vi.hoisted(() => vi.fn());
const emptyAccounts = vi.hoisted(() => [] as const);

vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ toastCaptainError }),
}));

vi.mock("@/lib/captain/fleet/use-fleet-refresh", () => ({
  useFleetRefresh: () => ({ refreshFleet }),
}));

vi.mock("@/lib/captain/refresh/use-captain-book-refresh", () => ({
  useCaptainBookRefresh: () => ({
    refreshBook,
    offerRefreshBook: false,
    hydrateDueSnapshot,
  }),
}));

vi.mock("@/lib/captain/accounts/accounts-picker-client-shared", () => ({
  loadFleetAccountsForPicker: () => Promise.resolve(emptyAccounts),
}));

import { CommandPalette } from "@/components/captain/command-palette";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: 1280,
  });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function keydown(target: Element, key: string) {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function setInputValue(input: HTMLInputElement, value: string) {
  const proto = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  );
  act(() => {
    proto?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function selectedOptionId(): string | null {
  return (
    document
      .querySelector("[role='option'][aria-selected='true']")
      ?.getAttribute("id") ?? null
  );
}

describe("CommandPalette arrow keys", () => {
  it("moves the active row while the search field is focused", async () => {
    await act(async () => {
      root.render(
        createElement(CommandPalette, {
          open: true,
          onOpenChange: () => undefined,
        }),
      );
    });

    const input = document.querySelector("input[role='combobox']");
    if (!(input instanceof HTMLInputElement)) {
      throw new Error("palette search missing");
    }

    setInputValue(input, "s");
    const options = document.querySelectorAll("[role='option']");
    expect(options.length).toBeGreaterThan(1);

    const first = selectedOptionId();
    expect(first).toBeTruthy();

    const down = keydown(input, "ArrowDown");
    expect(down.defaultPrevented).toBe(true);
    const second = selectedOptionId();
    expect(second).toBeTruthy();
    expect(second).not.toBe(first);

    const up = keydown(input, "ArrowUp");
    expect(up.defaultPrevented).toBe(true);
    expect(selectedOptionId()).toBe(first);
  });

  it("types in the Übersicht bar field and keeps the magnifying glass out of it", async () => {
    const searchHost = document.createElement("div");
    document.body.appendChild(searchHost);
    const onOpenChange = vi.fn();

    await act(async () => {
      root.render(
        createElement(CommandPalette, {
          open: true,
          onOpenChange,
          searchHost,
        }),
      );
    });

    const input = searchHost.querySelector("input[role='combobox']");
    if (!(input instanceof HTMLInputElement)) {
      throw new Error("bar search missing");
    }
    expect(input.placeholder).toBe("openSearchTooltip");
    expect(searchHost.querySelector("svg")).toBeNull();
    expect(
      document.querySelector("[data-testid='captain-bar-search-panel']"),
    ).toBeTruthy();

    setInputValue(input, "s");
    expect(document.querySelectorAll("[role='option']").length).toBeGreaterThan(
      1,
    );

    const escapeKey = keydown(input, "Escape");
    expect(escapeKey.defaultPrevented).toBe(true);
    expect(onOpenChange).toHaveBeenCalledWith(false);

    searchHost.remove();
  });
});
