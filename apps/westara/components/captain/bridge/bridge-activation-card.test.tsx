/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/components/captain/intro-scene/intro-scene", () => ({
  IntroScene: () => null,
}));
vi.mock("@/hooks/use-family-wealth-copy", () => ({
  useFamilyWealthCopy: () =>
    new Proxy(
      {},
      {
        get: (_target, key) =>
          key === "activationGoalCount" ? "{done}/{total}" : String(key),
      },
    ),
}));

import {
  type ActivationStepId,
  buildActivationChecklist,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  emptyTrackingSnapshotFields,
  type FamilyWealthOnboardingSnapshot,
} from "@/lib/captain/core/family-wealth-onboarding-shared";
import en from "@/messages/en.json";
import { BridgeActivationCard } from "./bridge-activation-card";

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

const CORE = [
  "setup-accounts",
  "fetch-activity",
  "broker-holdings",
  "plan-budget",
] as const satisfies readonly ActivationStepId[];

let root: Root | null = null;
let host: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("fetch", async () => new Response("{}"));
  localStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root?.unmount());
  host.remove();
  root = null;
  vi.unstubAllGlobals();
});

function render(
  mode: "live" | "finish" | "summary",
  patch: Partial<FamilyWealthOnboardingSnapshot> = {},
  skipped: Partial<Record<ActivationStepId, true>> = {},
) {
  act(() =>
    root?.render(
      <NextIntlClientProvider
        locale="en"
        messages={en}
        timeZone="Europe/Berlin"
      >
        <BridgeActivationCard
          model={buildActivationChecklist({
            snapshot: { ...snapshot, ...patch },
            focus: "unified",
            skipped,
            skipEnabled: true,
          })}
          focus="unified"
          mode={mode}
          handoffWelcome={false}
          showFocusHint={false}
          onDismiss={() => {}}
        />
      </NextIntlClientProvider>,
    ),
  );
}

const heading = () =>
  host.querySelector("#bridge-activation-heading")?.textContent;
const goalLine = () => host.querySelector("header p")?.textContent;

describe("BridgeActivationCard", () => {
  it("does not render a sample overview link on Day 0 or once data exists", () => {
    render("live");
    expect(
      host.querySelector('[data-testid="sample-overview-link"]'),
    ).toBeNull();
    act(() => root?.unmount());
    root = createRoot(host);
    render("live", { hasAnyAccount: true, hasCashLinked: true });
    expect(
      host.querySelector('[data-testid="sample-overview-link"]'),
    ).toBeNull();
  });

  it("offers the way by hand as a quiet link beside Later that opens a booking", () => {
    render("live", { hasAnyAccount: true, hasCashLinked: true });
    expect(goalLine()).toBe("1/4");
    const hand = [...host.querySelectorAll("a")].find(
      (link) => link.textContent === "activationFetchHandCta",
    );
    expect(hand?.getAttribute("href")).toBe("/budget/spend?create=1");
    expect(hand?.getAttribute("data-slot")).toBeNull();
  });

  it("hides optional steps and focus hint on Day 0 before step 1 is done", () => {
    render("live");
    expect(
      host.querySelector('[data-testid="bridge-activation-focus-hint"]'),
    ).toBeNull();
    expect(
      host.querySelector(".captain-setup-foot [aria-expanded]"),
    ).toBeNull();
  });

  it("keeps what can wait behind one labelled toggle once step 1 is done", () => {
    render("live", { hasAnyAccount: true, hasCashLinked: true });
    const toggle = host.querySelector<HTMLButtonElement>(
      ".captain-setup-foot [aria-expanded]",
    );
    const list = document.getElementById(
      toggle?.getAttribute("aria-controls") ?? "",
    );
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    expect(list?.hidden).toBe(true);
    act(() => toggle?.click());
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");
    expect(list?.hidden).toBe(false);
  });

  it("never says finished while core steps are only put off", () => {
    render(
      "summary",
      {},
      Object.fromEntries(CORE.map((id) => [id, true as const])),
    );
    expect(heading()).toBe("activationTitle");
    expect(goalLine()).toBe("0/4");
    for (const title of [
      "activationStepAccountsTitle",
      "activationFetchTitle",
      "activationStepBrokerTitle",
      "activationBudgetTitle",
    ]) {
      expect(
        host.querySelector(`[aria-label="${title}. activationUnskip"]`),
      ).not.toBeNull();
    }
  });

  it("says finished once every core step is really done", () => {
    render("summary", {
      hasAnyAccount: true,
      hasCashLinked: true,
      hasPortfolio: true,
      hasInvestmentAccount: true,
      hasRealBooking: true,
      hasBudgetPlan: true,
    });
    expect(heading()).toBe("activationCompleteTitle");
  });

  it("opens each later step on a press, quieter than the first", () => {
    render("live");
    expect(
      host.querySelectorAll("[data-testid^='bridge-activation-later-']"),
    ).toHaveLength(3);
    const row = host.querySelector<HTMLButtonElement>(
      "[data-testid='bridge-activation-later-plan-budget']",
    );
    const body = document.getElementById(
      row?.getAttribute("aria-controls") ?? "",
    );
    expect(row?.getAttribute("aria-expanded")).toBe("false");
    expect(body?.hidden).toBe(true);
    act(() => row?.click());
    expect(row?.getAttribute("aria-expanded")).toBe("true");
    expect(body?.hidden).toBe(false);
    expect(body?.querySelector("a")?.getAttribute("href")).toBe("/budget");
    // Another row takes its place; the first step stays the main one.
    act(() =>
      host
        .querySelector<HTMLButtonElement>(
          "[data-testid='bridge-activation-later-fetch-activity']",
        )
        ?.click(),
    );
    expect(body?.hidden).toBe(true);
    expect(host.querySelector(".captain-setup-step__title")?.textContent).toBe(
      "activationStepAccountsTitle",
    );
  });
});
