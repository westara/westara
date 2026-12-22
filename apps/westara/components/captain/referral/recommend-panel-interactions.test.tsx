/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RecommendPanel, RecommendPanelBody } from "./recommend-panel";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

const fetchJson = vi.fn();
vi.mock("@/lib/api/captain-fetch-shared", () => ({
  CaptainFetchError: class CaptainFetchError extends Error {},
  captainFetchJson: (...args: unknown[]) => fetchJson(...args),
}));

const share = {
  code: "k7m2qx9h",
  disabled: false,
  count: 0,
  shareUrl: "https://westara.io/einladung?ref=k7m2qx9h",
  shareText: "Schau es dir gern an",
  shareSubject: "Westara",
  canManage: true,
  rewardPending: false,
  reward: null,
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  fetchJson.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

function buttonByText(text: string): HTMLButtonElement {
  const button = [...host.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === text,
  );
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error(`button "${text}" missing`);
  }
  return button;
}

describe("RecommendPanel copy feedback", () => {
  it("restarts the copied reset when the same thing is copied again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fetchJson.mockResolvedValue({ ok: true, share });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });

    await act(async () => {
      root.render(createElement(RecommendPanel, { rewardsEnabled: false }));
    });

    await act(async () => {
      buttonByText("copy").click();
    });
    expect(buttonByText("copied")).toBeTruthy();

    await act(async () => {
      vi.advanceTimersByTime(1800);
    });
    await act(async () => {
      buttonByText("copied").click();
    });
    // 1.8s after the second copy the label must still say copied.
    await act(async () => {
      vi.advanceTimersByTime(1800);
    });
    expect(buttonByText("copied")).toBeTruthy();

    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    expect(buttonByText("copy")).toBeTruthy();
  });
});

describe("RecommendPanelBody confirm", () => {
  it("clears an earlier action's error when a confirm opens", async () => {
    const onClearError = vi.fn();
    await act(async () => {
      root.render(
        createElement(RecommendPanelBody, {
          share,
          rewardsEnabled: false,
          copied: null,
          busy: false,
          error: "boom",
          onCopyLink: () => undefined,
          onCopyCode: () => undefined,
          onShare: () => undefined,
          onMutate: async () => true,
          onClearError,
        }),
      );
    });

    const trigger = host.querySelector('[data-testid="recommend-link-menu"]');
    if (!(trigger instanceof HTMLElement)) throw new Error("menu missing");
    await act(async () => {
      trigger.dispatchEvent(
        new MouseEvent("pointerdown", { bubbles: true, button: 0 }),
      );
      trigger.dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true, button: 0 }),
      );
      trigger.click();
    });

    const item = [...document.querySelectorAll('[role="menuitem"]')].find(
      (el) => el.textContent?.trim() === "disable",
    );
    if (!(item instanceof HTMLElement)) throw new Error("menu item missing");
    await act(async () => {
      item.click();
    });

    expect(onClearError).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain("disableTitle");
  });
});
