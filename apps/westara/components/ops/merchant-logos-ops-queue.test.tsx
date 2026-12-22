/**
 * @vitest-environment happy-dom
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MerchantLogoQueue } from "@/components/ops/merchant-logos-ops-queue";
import type { MerchantLogoQueueRow } from "@/lib/captain/merchants/merchant-logo-queue-shared";
import { CaptainThemeContextProvider } from "@/providers/captain-theme-context";

vi.mock("next/image", () => ({
  default: () => null,
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) =>
    createElement("a", { href }, children),
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function row(index: number): MerchantLogoQueueRow {
  return {
    labelHash: index.toString(16).padStart(64, "a"),
    label: `shop ${index}`,
    domain: null,
    status: "missing",
    verdict: "open",
    hitCount: 100 - index,
    category: null,
  };
}

function renderQueue(rows: MerchantLogoQueueRow[]) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient();
  act(() => {
    root.render(
      <QueryClientProvider client={client}>
        <CaptainThemeContextProvider
          initialSnapshot={{
            preference: "light",
            resolvedTheme: "light",
          }}
        >
          <MerchantLogoQueue rows={rows} />
        </CaptainThemeContextProvider>
      </QueryClientProvider>,
    );
  });
  return { host, root };
}

describe("merchant logo queue pages", () => {
  let root: Root | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  it("moves to the next page of names", () => {
    const view = renderQueue(
      Array.from({ length: 30 }, (_, index) => row(index)),
    );
    root = view.root;
    expect(view.host.textContent).toContain("1–25 of 30");
    expect(view.host.textContent).toContain("shop 0");
    expect(view.host.textContent).not.toContain("shop 25");

    const next = [...view.host.querySelectorAll("button")].find(
      (button) => button.textContent === "Next",
    );
    expect(next?.hasAttribute("disabled")).toBe(false);
    act(() => {
      next?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    expect(view.host.textContent).toContain("26–30 of 30");
    expect(view.host.textContent).toContain("shop 25");
    expect(view.host.textContent).not.toContain("shop 0");

    const previous = [...view.host.querySelectorAll("button")].find(
      (button) => button.textContent === "Previous",
    );
    expect(previous?.hasAttribute("disabled")).toBe(false);
    act(() => {
      previous?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(view.host.textContent).toContain("1–25 of 30");
    expect(view.host.textContent).toContain("shop 0");
  });

  it("keeps moving forward", () => {
    const view = renderQueue(
      Array.from({ length: 60 }, (_, index) => row(index)),
    );
    root = view.root;
    const clickNext = () => {
      const next = [...view.host.querySelectorAll("button")].find(
        (button) => button.textContent === "Next",
      );
      act(() => {
        next?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    };
    clickNext();
    expect(view.host.textContent).toContain("26–50 of 60");
    clickNext();
    expect(view.host.textContent).toContain("51–60 of 60");
  });

  it("leaves both buttons off when the list fits on one page", () => {
    const view = renderQueue(
      Array.from({ length: 4 }, (_, index) => row(index)),
    );
    root = view.root;
    const previous = [...view.host.querySelectorAll("button")].find(
      (button) => button.textContent === "Previous",
    );
    const next = [...view.host.querySelectorAll("button")].find(
      (button) => button.textContent === "Next",
    );
    expect(view.host.textContent).toContain("1–4 of 4");
    expect(previous?.hasAttribute("disabled")).toBe(true);
    expect(next?.hasAttribute("disabled")).toBe(true);
  });

  it("names the logo search and the booking name", () => {
    const view = renderQueue([row(0)]);
    root = view.root;
    expect(view.host.textContent).toContain("Find a logo");
    expect(view.host.textContent).toContain("A shop name searches");
    expect(view.host.textContent).toContain("Match a booking");
    expect(view.host.textContent).toContain("Booking name");
    expect(view.host.textContent).not.toContain("Another name");
    expect(view.host.textContent).not.toContain("Pin a brand");
  });
});
