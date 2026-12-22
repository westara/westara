/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const captainFetchJson = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => false,
}));

vi.mock("@/hooks/use-format-locale", () => ({
  useFormatLocale: () => "en-GB",
}));

vi.mock("@/hooks/use-account-display-name", () => ({
  useAccountDisplayName: () => (name: string) => name,
}));

vi.mock("@/hooks/use-accounts-copy", () => ({
  useAccountsCopy: () => ({
    merge: {
      title: "Merge accounts",
      stepPick: "Pick",
      stepPreview: "Preview",
      stepConfirm: "Confirm",
      pickLegend: "Which stays",
      partnerLegend: "Which account joins",
      stays: "Stays",
      arrives: "Arrives",
      since: (year: string) => `since ${year}`,
      bookings: (count: number) => `${count} bookings`,
      liveLink: "Live link",
      noLink: "No link",
      next: "Next",
      back: "Back",
      confirm: "Confirm",
      cancel: "Cancel",
      overlap: () => "overlap",
      noOverlap: "No overlap",
      dupes: (count: number) => `${count} dupes`,
      moves: (count: number) => `${count} moves`,
      ambiguous: (count: number) => `${count} ambiguous`,
      keepBoth: "Keep both",
      dropOne: "Drop one",
      balance: (amount: string) => amount,
      balanceFromLink: (date: string) => date,
      nameStays: (name: string) => `name ${name}`,
      linkMoves: "Link moves",
      oldLinkRevoked: "Old link revoked",
      refs: () => "refs",
      toast: "Merged",
      undo: "Undo",
      undoDone: "Undone",
      settingsLine: () => "",
      refusedKind: "Kind",
      refusedCurrency: "Currency",
      refusedOwner: "Owner",
      needChoice: "Need a choice",
      noPartner: "No partner",
      confirmLead: "Confirm the merge",
      couldNot: "Could not merge",
      loading: "Loading",
    },
  }),
}));

vi.mock("@/lib/api/captain-fetch-shared", () => ({
  captainFetchJson,
  CaptainFetchError: class CaptainFetchError extends Error {
    code?: string;
  },
}));

import { AccountMergeSheet } from "./account-merge-sheet";

function row(id: string, name: string): AccountSettingsRow {
  return {
    id,
    name,
    nativeCurrency: "EUR",
    actualsCount: 1,
    hasBankLink: false,
    ibanLast4: null,
  } as AccountSettingsRow;
}

const source = row("source", "Source");
const alpha = row("partner-a", "Alpha");
const beta = row("partner-b", "Beta");

function previewFor(partnerId: string) {
  return {
    keepAccountId: "source",
    dropAccountId: partnerId,
    keepName: "Source",
    dropName: partnerId,
    keepCreatedAt: "2020-01-01",
    dropCreatedAt: "2021-06-01",
    keepBookingCount: 4,
    dropBookingCount: 2,
    keepHasLiveLink: false,
    dropHasLiveLink: false,
    windowStart: null,
    windowEnd: null,
    windowDays: null,
    pairCount: 0,
    moveCount: 3,
    ambiguous: [],
    balanceCents: null,
    balanceAsOf: null,
    contractCount: 0,
    ruleCount: 0,
    receiptCount: 0,
  };
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  captainFetchJson.mockImplementation(
    async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        partnerAccountId?: string;
      };
      return previewFor(body.partnerAccountId ?? "partner-a");
    },
  );
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  captainFetchJson.mockReset();
});

function renderSheet(candidates: readonly AccountSettingsRow[]) {
  act(() => {
    root.render(
      createElement(AccountMergeSheet, {
        open: true,
        onOpenChange: () => undefined,
        source,
        candidates,
        preferredPartnerId: "partner-a",
        onCompleted: () => undefined,
      }),
    );
  });
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function stepLabel(): string {
  return document.body.querySelector("p")?.textContent ?? "";
}

function checkedPartner(): string | null {
  const inputs = [
    ...document.body.querySelectorAll("input[name='account-merge-partner']"),
  ] as HTMLInputElement[];
  const checked = inputs.find((input) => input.checked);
  return checked?.closest("label")?.textContent?.trim() ?? null;
}

function clickPartner(name: string) {
  const label = [...document.body.querySelectorAll("label")].find((node) =>
    node.textContent?.includes(name),
  );
  const input = label?.querySelector("input");
  if (!(input instanceof HTMLInputElement)) {
    throw new Error(`missing partner ${name}`);
  }
  act(() => input.click());
}

function clickNext() {
  const button = [...document.body.querySelectorAll("button")].find(
    (node) => node.textContent === "Next",
  );
  if (!(button instanceof HTMLButtonElement)) throw new Error("missing Next");
  act(() => button.click());
}

describe("AccountMergeSheet partner reload", () => {
  it("keeps the chosen partner and step when the partner list reloads", async () => {
    renderSheet([alpha, beta]);
    await flush();
    expect(stepLabel()).toBe("Pick");
    expect(checkedPartner()).toBe("Alpha");

    clickPartner("Beta");
    await flush();
    expect(checkedPartner()).toBe("Beta");

    clickNext();
    expect(stepLabel()).toBe("Preview");
    const callsBeforeReload = captainFetchJson.mock.calls.length;

    renderSheet([row("partner-b", "Beta"), row("partner-a", "Alpha")]);
    await flush();

    expect(stepLabel()).toBe("Preview");
    expect(captainFetchJson.mock.calls.length).toBe(callsBeforeReload);
  });
});
