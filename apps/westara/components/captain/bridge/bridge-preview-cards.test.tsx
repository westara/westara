/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { state, echo } = vi.hoisted(() => ({
  state: {
    focus: "unified" as "household" | "unified" | "portfolio",
    checklist: false,
  },
  /** Copy hooks echo the key, so the test reads which line is shown. */
  echo: () =>
    new Proxy({}, { get: (_target, key) => String(key) }) as Record<
      string,
      string
    >,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/bridge/wealth",
  useRouter: () => ({ replace: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/captain/intro-scene/intro-scene", () => ({
  IntroScene: () => null,
}));
vi.mock("next-intl", () => ({
  useTranslations: (namespace: string) => (key: string) =>
    `${namespace}.${key}`,
}));
vi.mock("@/providers/captain-focus-provider", () => ({
  useCaptainFocus: () => ({ focus: state.focus }),
}));
vi.mock("@/providers/bridge-morning-story-provider", () => ({
  useBridgeMorningStory: () => ({
    signals: { activationChecklist: state.checklist },
  }),
}));
vi.mock("@/hooks/use-bridge-setup-progress", () => ({
  useBridgeSetupProgress: () => ({
    features: {},
    isSuccess: false,
    data: undefined,
    forceSetup: false,
    clearForceSetupOptimistic: () => {},
    invalidate: () => {},
  }),
}));
vi.mock("@/hooks/use-bridge-copy", () => ({
  useBridgeCopy: () => ({ charts: echo(), kpi: echo() }),
}));
vi.mock("@/hooks/use-family-wealth-copy", () => ({
  useFamilyWealthCopy: echo,
}));
vi.mock("@/hooks/use-fleet-copy", () => ({ useFleetCopy: echo }));

import {
  resumeActivationChecklist,
  setActivationStorageUserId,
  skipActivationStep,
} from "@/lib/captain/bridge/bridge-activation-client-shared";
import {
  householdPreviewRows,
  wealthPreviewRows,
} from "@/lib/captain/bridge/bridge-preview-cards-shared";
import {
  emptyTrackingSnapshotFields,
  type FamilyWealthOnboardingSnapshot,
} from "@/lib/captain/core/family-wealth-onboarding-shared";
import { BridgePreviewCards } from "./bridge-preview-cards";

const snapshot = {
  ...emptyTrackingSnapshotFields(),
  hasPortfolio: false,
  hasHousehold: false,
  hasAnyAccount: false,
  hasPortfolioAccount: false,
  hasCashLinked: false,
  hasFamilyMember: false,
  hasBudgetPlan: false,
  householdName: null,
  suggestedHouseholdName: "",
  year: 2026,
  month: 12,
} as FamilyWealthOnboardingSnapshot;

const wealthRows = wealthPreviewRows({
  showWealthChapter: false,
  wealthUnknown: false,
  showInvestmentChrome: true,
  hasTrades: false,
});
const householdRows = householdPreviewRows({
  hasMonth: false,
  hasBookings: false,
  showsCash: false,
  portemonnaieOn: true,
});

let root: Root | null = null;
let host: HTMLDivElement;

beforeEach(() => {
  // The card reports what was seen, put off and closed.
  vi.stubGlobal("fetch", async () => new Response("{}"));
  localStorage.clear();
  setActivationStorageUserId("captain-preview");
  state.focus = "unified";
  state.checklist = false;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root?.unmount());
  host.remove();
  root = null;
  setActivationStorageUserId(null);
  vi.unstubAllGlobals();
});

/** Puts every step off, as "Später" does; the server never learns of it. */
function putEverythingOff() {
  for (const id of [
    "household-name",
    "setup-accounts",
    "connect-bank",
    "open-banking",
    "fetch-activity",
    "plan-budget",
    "broker-holdings",
    "invite-family",
    "btc-watch",
  ] as const) {
    skipActivationStep(id);
  }
}

async function render(
  props: Partial<Parameters<typeof BridgePreviewCards>[0]>,
) {
  await act(async () => {
    root?.render(
      createElement(BridgePreviewCards, {
        rows: wealthRows,
        snapshot,
        ...props,
      }),
    );
    // One frame: what was put off is only known on this device.
    await new Promise((resolve) => setTimeout(resolve, 40));
  });
}

const cards = () =>
  [...host.querySelectorAll("[data-preview]")].map((card) =>
    card.getAttribute("data-preview"),
  );
const hrefs = () =>
  [...host.querySelectorAll("a")].map((link) => link.getAttribute("href"));

describe("BridgePreviewCards", () => {
  it("fills Vermögen once every step was put off and the card closed", async () => {
    putEverythingOff();
    await render({});
    expect(cards()).toEqual(["wealth", "accounts", "allocation", "trades"]);
    // Every card leads somewhere; the drawings stay out of the way.
    for (const card of host.querySelectorAll("[data-preview]")) {
      expect(card.querySelector("a")).not.toBeNull();
    }
    for (const svg of host.querySelectorAll("svg")) {
      expect(svg.closest("[aria-hidden]")).not.toBeNull();
    }
    // Each drawing says it is an example, and none carries a figure.
    for (const figure of host.querySelectorAll(".bridge-preview__figure")) {
      expect(figure.textContent).toBe("bridge.preview.example");
    }
  });

  it("fills Haushalt the same way, the statement first", async () => {
    putEverythingOff();
    await render({ rows: householdRows });
    expect(cards()).toEqual([
      "cashflow",
      "categories",
      "goals",
      "bookings",
      "cash",
    ]);
    expect(host.textContent).toContain("bridge.preview.householdTitle");
    expect(host.textContent).toContain("activationEmptyTileBankTitle");
  });

  it("puts a real card in the place of its drawing", async () => {
    putEverythingOff();
    await render({
      rows: householdRows,
      real: { goals: createElement("p", null, "Notgroschen"), cash: null },
    });
    expect(cards()).toEqual(["cashflow", "categories", "bookings", "cash"]);
    const goals = host.querySelector('[data-real="goals"]');
    expect(goals?.textContent).toBe("Notgroschen");
    expect(goals?.getAttribute("data-span")).toBe("side");
  });

  const golds = () =>
    [...host.querySelectorAll("a, button")].filter((node) =>
      /gold/.test(node.className),
    );
  const openStep = () =>
    host.querySelector("#bridge-getting-started h3")?.textContent;
  const setupButton = (label: string) =>
    [
      ...host.querySelectorAll<HTMLElement>("#bridge-getting-started button"),
    ].find(
      (node) =>
        node.textContent === label ||
        node.getAttribute("aria-label")?.startsWith(label),
    );

  it("Einrichten takes the first slot, the cards to come stand around it", async () => {
    state.checklist = true;
    await render({ leadStep: "setup-accounts" });
    const items = [...host.querySelectorAll(".bridge-preview > li")];
    expect(items[0]?.querySelector("#bridge-getting-started")).not.toBeNull();
    expect(items[0]?.getAttribute("data-span")).toBe("wide");
    expect(cards()).toEqual(["accounts", "allocation", "trades"]);
    expect(items[1]?.getAttribute("data-span")).toBe("side");
    expect(openStep()).toBe("activationStepAccountsTitle");
    expect(golds()).toHaveLength(1);
  });

  it("Haushalt opens with the statement and draws the month beside it", async () => {
    state.checklist = true;
    await render({ rows: householdRows, leadStep: "fetch-activity" });
    expect(openStep()).toBe("activationFetchTitle");
    expect(cards()[0]).toBe("cashflow");
    expect(
      host
        .querySelector('[data-preview="cashflow"]')
        ?.getAttribute("data-span"),
    ).toBe("side");
    expect(golds()).toHaveLength(1);
  });

  it("shows one step; the others are rows to open, and Später can be undone", async () => {
    state.checklist = true;
    await render({ leadStep: "setup-accounts" });
    const then = () =>
      [
        ...host.querySelectorAll(".captain-setup-then button[aria-expanded]"),
      ].map((node) => node.textContent);
    expect(then()).toEqual([
      "activationFetchTitle",
      "activationStepBrokerTitle",
      "activationBudgetTitle",
    ]);
    const bar = () =>
      host
        .querySelector('#bridge-getting-started [role="progressbar"]')
        ?.getAttribute("aria-valuenow");
    expect(bar()).toBe("0");
    await act(async () => setupButton("activationLater")?.click());
    expect(openStep()).toBe("activationFetchTitle");
    expect(bar()).toBe("0");
    await act(async () => setupButton("activationStepAccountsTitle")?.click());
    expect(openStep()).toBe("activationStepAccountsTitle");
  });

  it("closing Einrichten hands its slot to the lead card", async () => {
    state.checklist = true;
    await render({});
    const close = host.querySelector<HTMLButtonElement>(
      '[data-testid="bridge-activation-dismiss"]',
    );
    expect(close).not.toBeNull();
    await act(async () => {
      close?.click();
      state.checklist = false;
    });
    await render({});
    expect(host.querySelector("#bridge-getting-started")).toBeNull();
    expect(cards()[0]).toBe("wealth");
    expect(golds()).toHaveLength(1);
  });

  it("„Später“ on the last step hands over too, without a false finish", async () => {
    state.checklist = true;
    resumeActivationChecklist({ countReopen: false });
    await render({});
    expect(host.querySelector("#bridge-getting-started")).not.toBeNull();
    await act(async () => {
      putEverythingOff();
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    expect(host.querySelector("#bridge-getting-started")).toBeNull();
    expect(cards()[0]).toBe("wealth");
  });

  it("without a lead slot the open steps stay in the ring", async () => {
    state.checklist = true;
    await render({ rows: [["allocation", "trades"]] });
    expect(host.querySelector("#bridge-getting-started")).toBeNull();
    expect(cards()).toEqual(["allocation", "trades"]);
  });

  it("household focus: accounts first, then Haushalt, no broker file", async () => {
    putEverythingOff();
    state.focus = "household";
    await render({
      rows: wealthPreviewRows({
        showWealthChapter: false,
        wealthUnknown: false,
        showInvestmentChrome: false,
        hasTrades: false,
      }),
    });
    expect(hrefs()).toEqual(["/accounts", "/bridge/household", "/accounts"]);
    expect(host.textContent).toContain("bridgeEmptyTitleWealthHousehold");
  });

  it("portfolio focus leads with the broker file", async () => {
    putEverythingOff();
    state.focus = "portfolio";
    await render({});
    expect(hrefs()[0]).toBe("/import");
    expect(host.textContent).toContain("bridgeEmptyTitle");
  });

  it("keeps the viewed person on every link", async () => {
    putEverythingOff();
    await render({ rows: householdRows, person: "me" });
    const links = hrefs();
    expect(links.length).toBeGreaterThan(5);
    for (const href of links) expect(href).toContain("person=me");
  });
});
