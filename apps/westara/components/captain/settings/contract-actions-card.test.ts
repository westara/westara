import { CONTRACT_ACTION_PATHS } from "@captain/marketing-shared";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";

const billing = en.contractRequests.billing;

const queryState = vi.hoisted(() => ({
  data: null as unknown,
  isError: false,
}));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (key: string) => {
    const value = (billing as Record<string, string>)[key];
    return typeof value === "string" ? value : key;
  },
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
  }) => createElement("a", { href, ...rest }, children),
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    data: queryState.data,
    isError: queryState.isError,
  }),
}));

import {
  ContractActionsCard,
  fetchContractWindow,
} from "@/components/captain/settings/contract-actions-card";

const res = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status });

describe("fetchContractWindow", () => {
  it("throws on 503 so the card shows unavailable copy", async () => {
    const f = vi.fn(async () =>
      res(503, { code: "CONTRACT_WINDOW_UNAVAILABLE" }),
    ) as unknown as typeof fetch;
    await expect(fetchContractWindow(f)).rejects.toThrow(
      "CONTRACT_WINDOW_UNAVAILABLE",
    );
  });

  it("returns null on other non-2xx (e.g. 401)", async () => {
    const f = vi.fn(async () => res(401)) as unknown as typeof fetch;
    await expect(fetchContractWindow(f)).resolves.toBeNull();
  });

  it("returns the window on success", async () => {
    const window = { hasPaidContract: true, status: "within", endsAt: "x" };
    const f = vi.fn(async () =>
      res(200, { ok: true, window }),
    ) as unknown as typeof fetch;
    await expect(fetchContractWindow(f)).resolves.toEqual(window);
  });
});

describe("ContractActionsCard mounted 503", () => {
  it("shows no hint when the window fails and keeps cancel + withdraw links", () => {
    queryState.data = null;
    queryState.isError = true;
    const html = renderToStaticMarkup(createElement(ContractActionsCard));
    // renderToStaticMarkup escapes apostrophes (&#x27;).
    expect(html).not.toContain("can&#x27;t be loaded");
    expect(html).toContain(`href="${CONTRACT_ACTION_PATHS.cancel}"`);
    expect(html).toContain(`href="${CONTRACT_ACTION_PATHS.withdraw}"`);
    expect(html).toContain(billing.cancelLink);
    expect(html).toContain(billing.withdrawLink);
  });
});
