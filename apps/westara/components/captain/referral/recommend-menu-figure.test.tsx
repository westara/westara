/**
 * @vitest-environment happy-dom
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearAllReferralMenuFigureQueries,
  RecommendMenuFigure,
} from "./recommend-menu-figure";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next-intl", () => ({
  useTranslations:
    () => (key: string, values?: Record<string, string | number>) =>
      values?.count != null ? `${key}:${values.count}` : key,
}));

const fetchJson = vi.fn();
vi.mock("@/lib/api/captain-fetch-shared", () => ({
  captainFetchJson: (...args: unknown[]) => fetchJson(...args),
}));

let host: HTMLDivElement;
let root: Root;
let queryClient: QueryClient;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  queryClient = new QueryClient();
  fetchJson.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  queryClient.clear();
  host.remove();
});

async function renderFigure(active: boolean, userId: string | null = "user-1") {
  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(RecommendMenuFigure, { active, userId }),
      ),
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("RecommendMenuFigure", () => {
  it("does not fetch while the menu is closed", async () => {
    await renderFigure(false);
    expect(fetchJson).not.toHaveBeenCalled();
    expect(host.querySelector('[data-testid="recommend-menu-figure"]')).toBe(
      null,
    );
  });

  it("fetches on first open and serves repeat opens from cache", async () => {
    fetchJson.mockResolvedValue({
      ok: true,
      share: { reward: { monthsGranted: 2 }, rewardPending: false },
    });

    await renderFigure(true, "user-1");
    expect(fetchJson).toHaveBeenCalledTimes(1);
    expect(fetchJson).toHaveBeenCalledWith("/api/referral");
    expect(
      host.querySelector('[data-testid="recommend-menu-figure"]')?.textContent,
    ).toBe("menuMonths:2");

    await renderFigure(false, "user-1");
    await renderFigure(true, "user-1");
    expect(fetchJson).toHaveBeenCalledTimes(1);
    expect(
      host.querySelector('[data-testid="recommend-menu-figure"]')?.textContent,
    ).toBe("menuMonths:2");
  });

  it("renders pending state and hides when zero months are granted", async () => {
    fetchJson.mockResolvedValueOnce({
      ok: true,
      share: { reward: null, rewardPending: true },
    });

    await renderFigure(true, "user-pending");
    expect(
      host.querySelector('[data-testid="recommend-menu-figure"]')?.textContent,
    ).toBe("menuPending");

    fetchJson.mockResolvedValueOnce({
      ok: true,
      share: { reward: { monthsGranted: 0 }, rewardPending: false },
    });

    await renderFigure(true, "user-zero");
    expect(host.querySelector('[data-testid="recommend-menu-figure"]')).toBe(
      null,
    );
  });

  it("isolates cache across users and clears on sign-out", async () => {
    fetchJson
      .mockResolvedValueOnce({
        ok: true,
        share: { reward: { monthsGranted: 3 }, rewardPending: false },
      })
      .mockResolvedValueOnce({
        ok: true,
        share: { reward: { monthsGranted: 1 }, rewardPending: false },
      });

    await renderFigure(true, "user-a");
    expect(
      host.querySelector('[data-testid="recommend-menu-figure"]')?.textContent,
    ).toBe("menuMonths:3");

    await renderFigure(true, "user-b");
    expect(fetchJson).toHaveBeenCalledTimes(2);
    expect(
      host.querySelector('[data-testid="recommend-menu-figure"]')?.textContent,
    ).toBe("menuMonths:1");

    clearAllReferralMenuFigureQueries(queryClient);
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });

  it("fails quietly when /api/referral rejects", async () => {
    fetchJson.mockRejectedValueOnce(new Error("network"));

    await renderFigure(true, "user-err");
    expect(fetchJson).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[data-testid="recommend-menu-figure"]')).toBe(
      null,
    );
  });
});
