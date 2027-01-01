/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const seen = vi.hoisted(() => ({
  draft: {} as Record<string, { action: string; accountId: string | null }>,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/accounts",
  useRouter: () => ({ replace: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));
// The page just came back from the bank: the hook has no session yet.
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: null, status: "loading" }),
  getSession: async () => ({ user: { id: "me" } }),
}));
vi.mock("@/components/captain/bank-ais/bank-ais-connect-sheet", () => ({
  BankAisConnectSheet: () => null,
}));
vi.mock("@/components/captain/bank-ais/bank-ais-return-sheet-body", () => ({
  BankAisReturnSheetBody: ({ draft }: { draft: typeof seen.draft }) => {
    seen.draft = draft;
    return null;
  },
}));

import { BankAisReturnSheet } from "@/components/captain/bank-ais/bank-ais-return-sheet";

const messages = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../../messages/de.json"), "utf8"),
) as Record<string, unknown>;

const remote = {
  id: "giro",
  accountId: null,
  provider: "finapi",
  institutionId: "999",
  institutionName: "Musterbank",
  requisitionId: "req",
  vendorConnectionId: "vendor",
  providerAccountId: "remote-1",
  ibanMasked: "DE00••••0043",
  remoteKind: "cash",
  remoteDisplayName: "Kontokorrent",
  remoteHolderName: "Nina Beispiel",
  status: "linked",
  lastError: null,
  createdAt: "2026-12-25T08:00:00.000Z",
  updatedAt: "2026-12-25T08:00:00.000Z",
};

let root: Root | null = null;
let owner = "partner";

async function openAfterBank(outcome: "pending" | "linked") {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root?.render(
      <NextIntlClientProvider
        locale="de"
        messages={messages}
        timeZone="Europe/Berlin"
      >
        <QueryClientProvider client={new QueryClient()}>
          <BankAisReturnSheet
            open
            onOpenChange={() => {}}
            result={{ outcome, connectionId: "giro" } as never}
          />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );
    await new Promise((resolve) => setTimeout(resolve, 60));
  });
}

beforeEach(() => {
  seen.draft = {};
  vi.stubGlobal("fetch", async (input: string) => {
    const url = String(input);
    if (url.includes("/api/settings/accounts")) {
      return Response.json({
        accounts: [
          {
            id: "typed",
            userId: owner,
            name: "Girokonto",
            accountType: "bank_cash",
            nativeCurrency: "EUR",
          },
        ],
      });
    }
    if (url.includes("/api/settings/profile")) {
      return Response.json({ profile: { displayName: "Nina Beispiel" } });
    }
    if (url.includes("map-suggest")) return Response.json({ suggestions: [] });
    return Response.json({ connections: [remote], createdIds: [] });
  });
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe.each(["pending", "linked"] as const)(
  "back from the bank (%s) before the session is there",
  (outcome) => {
    it("never offers the partner's typed account", async () => {
      owner = "partner";
      await openAfterBank(outcome);
      expect(seen.draft.giro).toEqual({ action: "create", accountId: null });
    });

    it("still finds the captain's own", async () => {
      owner = "me";
      await openAfterBank(outcome);
      expect(seen.draft.giro).toEqual({ action: "link", accountId: "typed" });
    });
  },
);
