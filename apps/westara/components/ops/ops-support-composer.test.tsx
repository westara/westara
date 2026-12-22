/**
 * @vitest-environment happy-dom
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OpsSupportComposer } from "@/components/ops/ops-support-composer";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import type { OpsSupportTicketDetail } from "@/lib/ops/ops-support-ticket-shared";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/lib/ops/ops-query-shared", () => ({
  fetchOpsJson: vi.fn(),
}));

const fetchMock = vi.mocked(fetchOpsJson);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const detail: OpsSupportTicketDetail = {
  ref: "W-42",
  status: "open",
  severity: null,
  category: "bug",
  subject: "Import failed",
  email: "lena@example.org",
  name: "Lena",
  planHint: null,
  locale: "de",
  householdId: null,
  createdAt: "2026-10-25T08:00:00.000Z",
  slaDueAt: "2026-10-27T08:00:00.000Z",
  firstReplyAt: null,
  confirmationSentAt: null,
  messages: [],
};

let host: HTMLDivElement;
let root: Root;

function render(node: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  act(() => {
    root.render(createElement(QueryClientProvider, { client }, node));
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function buttonNamed(name: string): HTMLButtonElement | undefined {
  return [...document.body.querySelectorAll("button")].find(
    (button) => button.textContent?.trim() === name,
  );
}

describe("OpsSupportComposer send gate", () => {
  it("does not mail on the first click and shows the address plus a preview", () => {
    render(createElement(OpsSupportComposer, { detail, ticketRef: "W-42" }));
    const area = host.querySelector("textarea");
    expect(area).toBeTruthy();
    act(() => {
      const proto = window.HTMLTextAreaElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      setter?.call(area, "We are looking at the import.");
      area?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const send = buttonNamed("Send");
    expect(send?.disabled).toBe(false);
    act(() => {
      send?.click();
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Send this reply?");
    expect(document.body.textContent).toContain("lena@example.org");
    expect(document.body.textContent).toContain(
      "We are looking at the import.",
    );
  });

  it("saves a note without a confirm sheet", async () => {
    fetchMock.mockResolvedValue(detail);
    render(createElement(OpsSupportComposer, { detail, ticketRef: "W-42" }));
    const noteMode = document.body.querySelector(
      "[data-segment='note']",
    ) as HTMLButtonElement | null;
    expect(noteMode).toBeTruthy();
    act(() => {
      noteMode?.click();
    });
    const area = host.querySelector("textarea");
    act(() => {
      const proto = window.HTMLTextAreaElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      setter?.call(area, "Checked the file.");
      area?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const save = buttonNamed("Save note");
    expect(save).toBeTruthy();
    await act(async () => {
      save?.click();
    });
    expect(document.body.textContent).not.toContain("Send this reply?");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
