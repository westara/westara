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

const { router, server, view } = vi.hoisted(() => ({
  router: { replace: () => {}, refresh: vi.fn() },
  server: { ok: true, offline: false },
  view: { focus: "unified" as "unified" | "household" | "portfolio" },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/bridge/wealth",
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/providers/captain-focus-provider", () => ({
  useCaptainFocus: () => ({ focus: view.focus }),
}));
vi.mock("@/components/captain/intro-scene/intro-scene", () => ({
  IntroScene: ({ currency }: { currency?: string }) => (
    <div data-testid="intro-scene-currency" data-currency={currency ?? "EUR"} />
  ),
}));

import { BridgeActivationCard } from "@/components/captain/bridge/bridge-activation-card";
import { BridgeAddAccountProvider } from "@/components/captain/bridge/bridge-add-account";
import {
  type ActivationStepId,
  buildActivationChecklist,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  emptyTrackingSnapshotFields,
  type FamilyWealthOnboardingSnapshot,
} from "@/lib/captain/core/family-wealth-onboarding-shared";
import { PARKED_PREFERENCE_SETTLED_EVENT } from "@/lib/onboarding/preference-wizard-shared";

const messages = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../../messages/de.json"), "utf8"),
) as Record<string, unknown>;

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

let root: Root | null = null;
let calls: { url: string; body: Record<string, unknown> }[] = [];

const field = () =>
  document.querySelector<HTMLInputElement>(
    '[data-testid="bridge-first-balance-input"]',
  );
const form = () =>
  document.querySelector<HTMLFormElement>(
    '[data-testid="bridge-first-balance"]',
  );
const settling = () =>
  document.querySelector<HTMLElement>(
    '[data-testid="bridge-setup-currency-settling"]',
  );
const saves = (part: string) => calls.filter((call) => call.url.includes(part));
const button = (label: string) =>
  [...document.querySelectorAll("button")].find(
    (node) => node.textContent === label,
  );

function render({
  baseCurrency = "EUR",
  baseCurrencySettled = true,
  own = true,
  leadStep = "setup-accounts" as ActivationStepId,
} = {}) {
  act(() =>
    root?.render(
      <NextIntlClientProvider
        locale="de"
        messages={messages}
        timeZone="Europe/Berlin"
      >
        <QueryClientProvider client={new QueryClient()}>
          <BridgeAddAccountProvider
            baseCurrency={baseCurrency}
            baseCurrencySettled={baseCurrencySettled}
            showPortemonnaie
            portemonnaieTaken={false}
            portemonnaieSubjectIsViewer={own}
          >
            <BridgeActivationCard
              model={buildActivationChecklist({ snapshot, focus: view.focus })}
              focus={view.focus}
              mode="live"
              handoffWelcome={false}
              showFocusHint={false}
              onDismiss={() => {}}
              leadStep={leadStep}
            />
          </BridgeAddAccountProvider>
        </QueryClientProvider>
      </NextIntlClientProvider>,
    ),
  );
}

function type(value: string) {
  const input = field() as HTMLInputElement;
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function submit(times = 1) {
  await act(async () => {
    for (let i = 0; i < times; i += 1) {
      form()?.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

beforeEach(() => {
  calls = [];
  server.ok = true;
  server.offline = false;
  view.focus = "unified";
  router.refresh.mockClear();
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    if (String(url).includes("/api/accounts/first-balance")) {
      if (server.offline) throw new TypeError("Failed to fetch");
      return server.ok
        ? Response.json(
            {
              ok: true,
              account: { id: "acc-1", name: "Girokonto" },
              result: { message: "ok" },
              created: true,
            },
            { status: 201 },
          )
        : Response.json({ error: "Nicht gespeichert" }, { status: 422 });
    }
    return Response.json({ ok: true });
  });
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("first balance on Vermögen", () => {
  it("turns one amount into a current account with today's balance in one atomic request", async () => {
    render();
    type("2340,50");
    await submit();
    expect(saves("/api/settings/accounts")).toHaveLength(0);
    expect(saves("/api/import/cash")).toHaveLength(0);
    expect(saves("/api/accounts/first-balance")).toHaveLength(1);
    expect(saves("/api/accounts/first-balance")[0]?.body).toMatchObject({
      name: "Girokonto",
      balanceEur: 2340.5,
      idempotencyKey: expect.any(String),
    });
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["1.250", 1250],
    ["-80,25", -80.25],
    ["0", 0],
  ])("reads %s as %d", async (typed, amount) => {
    render();
    type(typed);
    await submit();
    expect(saves("/api/accounts/first-balance")[0]?.body.balanceEur).toBe(
      amount,
    );
  });

  it.each(["", "abc"])("saves nothing for „%s“ and says why", async (typed) => {
    render();
    if (typed) type(typed);
    await submit();
    expect(saves("/api/accounts/first-balance")).toHaveLength(0);
    expect(form()?.querySelector('[role="alert"]')?.textContent).toContain(
      "Trag einen Betrag ein",
    );
    expect(document.activeElement).toBe(field());
  });

  it("a double press sends one atomic request", async () => {
    render();
    type("100");
    await submit(2);
    expect(saves("/api/accounts/first-balance")).toHaveLength(1);
  });

  it("retries with the exact same idempotencyKey after a failed save", async () => {
    server.ok = false;
    render();
    type("100");
    await submit();
    expect(form()?.querySelector('[role="alert"]')).not.toBeNull();
    expect(field()?.value).toContain("100");
    expect(router.refresh).not.toHaveBeenCalled();
    // Atomic rollback leaves no account behind, so the alternate link stays open.
    expect(button("Anderes Konto")).toBeDefined();

    server.ok = true;
    await submit();
    const atomicCalls = saves("/api/accounts/first-balance");
    expect(atomicCalls).toHaveLength(2);
    expect(atomicCalls[0]?.body.idempotencyKey).toBe(
      atomicCalls[1]?.body.idempotencyKey,
    );
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("speaks the captain's language offline and keeps the amount for retry", async () => {
    server.offline = true;
    render();
    type("1250");
    await submit();
    expect(form()?.querySelector('[role="alert"]')?.textContent).toBe(
      "Der Kontostand wurde nicht gespeichert. Versuch es noch einmal.",
    );
    expect(field()?.value).toContain("1250");
    expect(field()?.disabled).toBe(false);
    expect(document.activeElement).toBe(field());
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("other accounts open the full form", async () => {
    render();
    await act(async () => {
      button("Anderes Konto")?.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(
      document.querySelector('[data-testid="account-form-sheet"]'),
    ).not.toBeNull();
  });

  it("waits for baseCurrency to settle before mounting BridgeFirstBalance (no CHF morph)", () => {
    // New Europe/Zurich captain starts with default EUR before ParkedPreferenceFinish settles CHF.
    render({ baseCurrency: "EUR", baseCurrencySettled: false });
    expect(form()).toBeNull();
    expect(settling()).not.toBeNull();

    // ParkedPreferenceFinish settles CHF -> neutral setup step renders with CHF illustration, never EUR box.
    act(() => {
      window.dispatchEvent(
        new CustomEvent(PARKED_PREFERENCE_SETTLED_EVENT, {
          detail: { baseCurrency: "CHF" },
        }),
      );
    });
    expect(settling()).toBeNull();
    expect(form()).toBeNull();
    expect(button("Konto anlegen")).toBeDefined();
    expect(
      document
        .querySelector('[data-testid="intro-scene-currency"]')
        ?.getAttribute("data-currency"),
    ).toBe("CHF");
  });

  it("mounts BridgeFirstBalance once ParkedPreferenceFinish settles EUR", () => {
    render({ baseCurrency: "EUR", baseCurrencySettled: false });
    expect(form()).toBeNull();
    expect(settling()).not.toBeNull();

    act(() => {
      window.dispatchEvent(
        new CustomEvent(PARKED_PREFERENCE_SETTLED_EVENT, {
          detail: { baseCurrency: "EUR" },
        }),
      );
    });
    expect(settling()).toBeNull();
    expect(form()).not.toBeNull();
  });

  it("asks only for the captain's own euros, and only on Vermögen", () => {
    render({ baseCurrency: "USD" });
    expect(form()).toBeNull();
    expect(button("Konto anlegen")).toBeDefined();
    expect(
      document
        .querySelector('[data-testid="intro-scene-currency"]')
        ?.getAttribute("data-currency"),
    ).toBe("USD");
    render({ baseCurrency: "GBP" });
    expect(form()).toBeNull();
    expect(
      document
        .querySelector('[data-testid="intro-scene-currency"]')
        ?.getAttribute("data-currency"),
    ).toBe("GBP");
    render({ own: false });
    expect(form()).toBeNull();
    render({ leadStep: "fetch-activity" });
    expect(form()).toBeNull();
    view.focus = "portfolio";
    render();
    expect(form()).toBeNull();
  });
});
