/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { WhatsNewSheetModel } from "@/lib/captain/whats-new/whats-new-sheet-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => false,
}));

import { WhatsNewReleaseHost } from "@/components/captain/whats-new/whats-new-release-sheet";

const DISMISSED_KEY = "westara.whatsNew.dismissed";

const messages = JSON.parse(
  readFileSync(
    path.resolve(
      __dirname,
      "../../../lib/i18n/namespace-snippets/whats-new-en.json",
    ),
    "utf8",
  ),
) as Record<string, unknown>;

const roots: Root[] = [];

const release: WhatsNewSheetModel = {
  releaseId: "2026-10-23-live",
  date: "2026-10-23",
  dateLabel: "23 October 2026",
  headline: "Live headline from the changelog",
  summary: "Live summary from the changelog",
  areas: [{ id: "haushalt", label: "Household" }],
  plans: [],
  updates: [
    {
      id: "neu:0",
      groupId: "neu",
      groupLabel: "New",
      text: "Live bullet from the changelog",
      plans: [{ id: "solo", label: "Solo" }],
      saved: null,
    },
  ],
};

function mount(node: ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  act(() => {
    root.render(
      <NextIntlClientProvider
        locale="en"
        messages={messages}
        timeZone="Europe/Berlin"
      >
        {node}
      </NextIntlClientProvider>,
    );
  });
}

function unmountMounted() {
  for (const item of roots) act(() => item.unmount());
  roots.length = 0;
  document.body.replaceChildren();
}

async function clickTestId(id: string) {
  const el = document.querySelector(`[data-testid="${id}"]`);
  if (!(el instanceof HTMLElement)) throw new Error(`missing ${id}`);
  await act(async () => {
    el.click();
  });
}

function typeComment(value: string) {
  const area = document.querySelector("textarea");
  if (!(area instanceof HTMLTextAreaElement)) {
    throw new Error("missing comment");
  }
  act(() => {
    const proto = window.HTMLTextAreaElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    setter?.call(area, value);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function voteCalls(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.filter((call) =>
    String(call[0]).endsWith("/vote"),
  );
}

function dismissCalls(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.filter((call) =>
    String(call[0]).endsWith("/dismiss"),
  );
}

afterEach(() => {
  unmountMounted();
  window.localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("WhatsNewReleaseHost", () => {
  it("renders nothing when there is no unseen LIVE release", () => {
    mount(createElement(WhatsNewReleaseHost, { release: null }));
    expect(
      document.querySelector("[data-testid='whats-new-sheet']"),
    ).toBeNull();
    expect(document.body.textContent).not.toContain("What's new");
  });

  it("saves a thumb immediately, then a comment, and returns focus", async () => {
    const before = document.createElement("button");
    before.id = "return-focus";
    document.body.append(before);
    before.focus();
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    mount(createElement(WhatsNewReleaseHost, { release }));

    expect(document.body.textContent).toContain(
      "Live headline from the changelog",
    );
    expect(document.body.textContent).toContain(
      "Live summary from the changelog",
    );
    expect(document.body.textContent).toContain(
      "Live bullet from the changelog",
    );
    expect(document.body.textContent).toContain("Household");
    expect(document.body.textContent).toContain("Solo");
    const title = document.querySelector("[data-slot='sheet-title']");
    const description = document.querySelector(
      "[data-slot='sheet-description']",
    );
    expect(title?.textContent).toBe("What's new");
    expect(description?.textContent).toBe("What changed in this release.");

    const up = document.querySelector("[data-testid='whats-new-up-neu:0']");
    const down = document.querySelector("[data-testid='whats-new-down-neu:0']");
    expect(up?.tagName).toBe("BUTTON");
    expect(down?.tagName).toBe("BUTTON");
    expect(up?.textContent).toContain("Helpful");
    expect(down?.textContent).toContain("Not helpful");
    expect(up?.getAttribute("aria-pressed")).toBe("false");
    expect(down?.getAttribute("aria-pressed")).toBe("false");
    expect(document.querySelector("textarea")).toBeNull();
    expect(
      document.querySelector("[data-testid='whats-new-send-neu:0']"),
    ).toBeNull();

    await clickTestId("whats-new-up-neu:0");
    expect(
      document
        .querySelector("[data-testid='whats-new-up-neu:0']")
        ?.getAttribute("aria-pressed"),
    ).toBe("true");
    expect(voteCalls(fetchMock)).toHaveLength(1);
    expect(JSON.parse(String(voteCalls(fetchMock)[0]?.[1]?.body))).toEqual({
      releaseId: release.releaseId,
      updateId: "neu:0",
      value: "up",
      comment: "",
    });
    const status = document.querySelector(
      "[data-testid='whats-new-status-neu:0']",
    );
    expect(status?.getAttribute("role")).toBe("status");
    expect(status?.getAttribute("aria-live")).toBe("polite");
    expect(status?.textContent).toBe("Thanks, saved");
    expect(document.querySelector("textarea")).not.toBeNull();
    expect(document.body.textContent).toContain("Comment");
    expect(document.body.textContent).toContain("Send comment");
    const remaining = document.querySelector(
      "[data-testid='whats-new-remaining-neu:0']",
    );
    const area = document.querySelector("textarea");
    expect(area?.getAttribute("aria-describedby")).toContain(remaining?.id);
    expect(remaining?.textContent).toBe("500 characters left");

    await clickTestId("whats-new-up-neu:0");
    expect(voteCalls(fetchMock)).toHaveLength(1);
    expect(
      document
        .querySelector("[data-testid='whats-new-up-neu:0']")
        ?.getAttribute("aria-pressed"),
    ).toBe("true");

    typeComment("Clearer totals");
    expect(
      document.querySelector("[data-testid='whats-new-remaining-neu:0']")
        ?.textContent,
    ).toBe("486 characters left");
    await clickTestId("whats-new-send-neu:0");
    expect(voteCalls(fetchMock)).toHaveLength(2);
    expect(JSON.parse(String(voteCalls(fetchMock)[1]?.[1]?.body))).toEqual({
      releaseId: release.releaseId,
      updateId: "neu:0",
      value: "up",
      comment: "Clearer totals",
    });
    expect(
      document.querySelector("[data-testid='whats-new-status-neu:0']")
        ?.textContent,
    ).toBe("Thanks, saved");

    await clickTestId("whats-new-done");
    expect(
      document.querySelector("[data-testid='whats-new-sheet']"),
    ).toBeNull();
    expect(document.activeElement).toBe(before);
    expect(dismissCalls(fetchMock)).toHaveLength(1);
    expect(window.localStorage.getItem(DISMISSED_KEY)).toBeNull();
  });

  it("shows an alert and retries a failed vote", async () => {
    let voteOk = false;
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).endsWith("/vote")) {
        return new Response(JSON.stringify({ ok: voteOk }), {
          status: voteOk ? 200 : 500,
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    mount(createElement(WhatsNewReleaseHost, { release }));

    await clickTestId("whats-new-up-neu:0");
    const alert = document.querySelector("[role='alert']");
    expect(alert?.textContent).toBe("That vote did not save.");
    expect(document.body.textContent).toContain("Try again");
    expect(
      document.querySelector("[data-testid='whats-new-status-neu:0']")
        ?.textContent,
    ).toBe("");
    expect(document.querySelector("textarea")).not.toBeNull();

    voteOk = true;
    await clickTestId("whats-new-send-neu:0");
    expect(voteCalls(fetchMock)).toHaveLength(2);
    expect(document.querySelector("[role='alert']")).toBeNull();
    expect(
      document.querySelector("[data-testid='whats-new-status-neu:0']")
        ?.textContent,
    ).toBe("Thanks, saved");
    expect(
      document
        .querySelector("[data-testid='whats-new-up-neu:0']")
        ?.getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("closes when dismiss fails, remembers the release, and retries once", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ ok: false }), { status: 500 });
    });
    vi.stubGlobal("fetch", fetchMock);
    mount(createElement(WhatsNewReleaseHost, { release }));
    await clickTestId("whats-new-done");
    expect(
      document.querySelector("[data-testid='whats-new-sheet']"),
    ).toBeNull();
    expect(window.localStorage.getItem(DISMISSED_KEY)).toBe(release.releaseId);
    expect(dismissCalls(fetchMock)).toHaveLength(1);
    expect(document.body.textContent).not.toContain(
      "Closing did not work. Try again.",
    );

    unmountMounted();
    mount(createElement(WhatsNewReleaseHost, { release }));
    expect(
      document.querySelector("[data-testid='whats-new-sheet']"),
    ).toBeNull();
    expect(dismissCalls(fetchMock)).toHaveLength(2);
    await act(async () => {
      await Promise.resolve();
    });
    expect(dismissCalls(fetchMock)).toHaveLength(2);
    expect(window.localStorage.getItem(DISMISSED_KEY)).toBe(release.releaseId);
  });

  it("still shows a release that is not the stored dismiss", () => {
    window.localStorage.setItem(DISMISSED_KEY, "other-release");
    mount(createElement(WhatsNewReleaseHost, { release }));
    expect(
      document.querySelector("[data-testid='whats-new-sheet']"),
    ).not.toBeNull();
  });
});
