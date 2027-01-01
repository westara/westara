/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CaptainNotices } from "@/components/captain/notices/captain-notices";
import type { NoticeDraft } from "@/lib/captain/notices/notices-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({
    data: { user: { id: "user-1" } },
    status: "authenticated",
  }),
}));

vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ toastCaptainError: vi.fn() }),
}));

const family: NoticeDraft = {
  id: "hint.family.test",
  kind: "hint",
  priority: 20,
  placement: "slot",
  raisedAt: 0,
  urgent: false,
  icon: "people",
  copyKey: "family",
};

function renderNotices() {
  return createElement(CaptainNotices, {
    surface: "budget",
    drafts: [family],
    onHintLink: () => {},
  });
}

describe("CaptainNotices hydration", () => {
  let root: Root | null = null;

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    document.body.innerHTML = "";
  });

  it("hydrates the list without aria-hidden and keeps the link button out of a paragraph", async () => {
    const html = renderToString(renderNotices());
    const host = document.createElement("div");
    document.body.appendChild(host);
    host.innerHTML = html;

    const list = host.querySelector(
      "[data-testid=captain-notice]",
    )?.parentElement;
    expect(list?.className).toBe("flex flex-col gap-3");
    expect(list?.getAttribute("aria-hidden")).toBeNull();
    const link = list?.querySelector("button");
    expect(link).not.toBeNull();
    expect(link?.parentElement?.tagName).not.toBe("P");

    const errors: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args) => {
      errors.push(args.map((part) => String(part)).join(" "));
    });
    await act(async () => {
      root = hydrateRoot(host, renderNotices());
    });
    spy.mockRestore();

    expect(errors.join("\n")).not.toMatch(/hydrat|aria-hidden/i);
    expect(
      host
        .querySelector("[data-testid=captain-notice]")
        ?.parentElement?.getAttribute("aria-hidden"),
    ).toBeNull();
  });
});

describe("in-page hints read as one quiet line (2026-12-21)", () => {
  const backlog: NoticeDraft = {
    id: "nudge.uncategorized.me",
    kind: "hint",
    priority: 20,
    placement: "inline",
    raisedAt: 0,
    urgent: false,
    icon: "info",
    copyKey: "uncategorizedBacklog",
    href: "/budget/spend?category=Other",
    nudgeCount: 15,
  };

  function html(draft: NoticeDraft) {
    return renderToString(
      createElement(CaptainNotices, {
        surface: "spend",
        drafts: [draft],
        onHintLink: () => {},
      }),
    );
  }

  it("puts icon, title · sentence, link and dismiss on one row", () => {
    const host = document.createElement("div");
    host.innerHTML = html(backlog);
    const notice = host.querySelector("[data-testid=captain-notice]");
    expect(notice?.className).toContain("captain-hint-card");
    // No tinted fill: the old card was louder than the numbers.
    expect(notice?.className).not.toContain("bg-muted");
    const row = notice?.querySelector("[data-hint-row]");
    expect(row).not.toBeNull();
    const text = row?.querySelector("p.captain-hint-row__text");
    expect(text?.querySelector(".captain-hint-row__title")?.textContent).toBe(
      "uncategorizedBacklog.title",
    );
    expect(
      text?.querySelector(".captain-hint-row__sentence")?.textContent,
    ).toBe("uncategorizedBacklog.sentence");
    // The eyebrow is still spoken, not shown.
    expect(text?.querySelector(".sr-only")?.textContent).toBe("eyebrowHint: ");
    const buttons = row?.querySelectorAll(":scope > button");
    expect(buttons?.length).toBe(2);
    expect(buttons?.[0]?.className).toContain("captain-hint-row__link");
    // The close button names the hint it closes.
    expect(buttons?.[1]?.getAttribute("aria-label")).toContain(
      "uncategorizedBacklog.title",
    );
  });

  it("keeps bank actions in their own compact shell with the pill", () => {
    const host = document.createElement("div");
    host.innerHTML = html({
      ...backlog,
      id: "action.sync.test",
      kind: "action",
      copyKey: "sync",
      icon: "refresh",
    });
    const notice = host.querySelector("[data-testid=captain-notice]");
    expect(notice?.querySelector("[data-hint-row]")).toBeNull();
    expect(notice?.querySelector("[data-action-row]")).not.toBeNull();
    expect(notice?.className).toContain("captain-action-card");
    expect(notice?.className).not.toContain("captain-hint-card");
    expect(notice?.className).not.toContain("indigo");
  });

  it("collapses identical action notices into one bar", () => {
    const first: NoticeDraft = {
      ...backlog,
      id: "account.sync.acc-1",
      kind: "action",
      placement: "banner",
      priority: 80,
      copyKey: "sync",
      syncCause: "failed",
      icon: "refresh",
      opensAccount: true,
      accountId: "acc-1",
    };
    const second: NoticeDraft = {
      ...first,
      id: "account.sync.acc-2",
      accountId: "acc-2",
    };
    const rendered = renderToString(
      createElement(CaptainNotices, {
        surface: "accounts",
        drafts: [first, second],
      }),
    );
    const host = document.createElement("div");
    host.innerHTML = rendered;
    expect(host.querySelectorAll("[data-testid=captain-notice]")).toHaveLength(
      1,
    );
  });
});
