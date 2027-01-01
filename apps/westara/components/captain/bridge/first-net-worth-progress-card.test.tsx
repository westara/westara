/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bindActivationStorageUserIdSilent } from "@/lib/captain/bridge/bridge-activation-client-shared";
import { writeBridgeWealthAmountsHidden } from "@/lib/captain/bridge/bridge-wealth-privacy-shared";
import {
  readFirstNetWorthRecord,
  writeFirstNetWorthRecord,
} from "@/lib/captain/bridge/first-net-worth-client-shared";
import type { FirstNetWorthFacts } from "@/lib/captain/bridge/first-net-worth-progress-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children?: ReactNode;
  }) => createElement("a", { href, ...props }, children),
}));

import { FirstNetWorthMoment } from "@/components/captain/bridge/first-net-worth-moment";
import { FirstNetWorthProgressCard } from "@/components/captain/bridge/first-net-worth-progress-card";

const messages = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../../messages/en.json"), "utf8"),
) as Record<string, unknown>;

type Landmarks = { heading: boolean; main: boolean };

const roots: Root[] = [];
let root: Root | null = null;
let landmarks: Landmarks = { heading: true, main: true };

function facts(
  overrides: Partial<FirstNetWorthFacts> = {},
): FirstNetWorthFacts {
  return {
    hasFileImport: false,
    hasManualAccount: false,
    hasBargeldKonto: false,
    hasSachwert: false,
    realTotalShown: false,
    total: null,
    currency: "EUR",
    ...overrides,
  };
}

function tree(cardFacts: FirstNetWorthFacts, href?: string) {
  const card = <FirstNetWorthProgressCard facts={cardFacts} href={href} />;
  const body = (
    <>
      {landmarks.heading ? (
        <h2 id="bridge-activation-heading">Set up</h2>
      ) : null}
      {card}
      {href ? null : <FirstNetWorthMoment facts={cardFacts} />}
    </>
  );
  return (
    <NextIntlClientProvider
      locale="en"
      messages={messages}
      timeZone="Europe/Berlin"
    >
      {landmarks.main ? (
        <main id="main-content" tabIndex={-1}>
          {body}
        </main>
      ) : (
        body
      )}
    </NextIntlClientProvider>
  );
}

function mount(cardFacts: FirstNetWorthFacts, options?: Partial<Landmarks>) {
  landmarks = {
    heading: options?.heading ?? true,
    main: options?.main ?? true,
  };
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  roots.push(root);
  act(() => {
    root?.render(tree(cardFacts));
  });
}

function rerender(cardFacts: FirstNetWorthFacts) {
  if (!root) throw new Error("mount first");
  act(() => {
    root?.render(tree(cardFacts));
  });
}

beforeEach(() => {
  localStorage.clear();
  bindActivationStorageUserIdSilent("captain-test");
});

afterEach(() => {
  for (const item of roots) act(() => item.unmount());
  roots.length = 0;
  root = null;
  document.body.replaceChildren();
  bindActivationStorageUserIdSilent(null);
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("FirstNetWorthProgressCard", () => {
  it("does not paint the three-step list while the total is missing", () => {
    mount(facts());
    expect(
      document.querySelector("[data-testid='first-net-worth-progress']"),
    ).toBeNull();
  });

  it("is one line on Haushalt that opens Vermögen and is not used up", () => {
    writeFirstNetWorthRecord("active");
    const known = facts({ realTotalShown: true, total: 4212.88 });
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    roots.push(root);
    act(() => root?.render(tree(known, "/bridge/wealth")));
    expect(host.querySelector("a")?.getAttribute("href")).toBe(
      "/bridge/wealth",
    );
    expect(host.querySelector("button")).toBeNull();
    expect(host.textContent).toContain("4,212.88");
    expect(host.querySelector("[data-phase='line']")).not.toBeNull();

    act(() => writeBridgeWealthAmountsHidden(true));
    expect(host.textContent).not.toMatch(/\d/);
    act(() => writeBridgeWealthAmountsHidden(false));
  });

  it("does not paint the three-step list after an account exists", () => {
    mount(facts({ hasManualAccount: true, hasBargeldKonto: true }));
    expect(
      document.querySelector("[data-testid='first-net-worth-progress']"),
    ).toBeNull();
  });

  it("hides an existing household that already has a total and does not steal focus", () => {
    const prior = document.createElement("button");
    prior.type = "button";
    document.body.append(prior);
    prior.focus();

    mount(facts({ realTotalShown: true, total: 1480 }));

    expect(
      document.querySelector("[data-testid='first-net-worth-progress']"),
    ).toBeNull();
    expect(document.activeElement).toBe(prior);
  });

  it("marks the first total in the wealth card, once, without a second card", () => {
    const waiting = facts({ hasManualAccount: true, hasBargeldKonto: true });
    mount(waiting);
    expect(readFirstNetWorthRecord()).toBe("active");
    const moment = () =>
      document.querySelector("[data-testid='first-net-worth-moment']");
    expect(moment()).toBeNull();

    const known = facts({ ...waiting, realTotalShown: true, total: 1480 });
    rerender(known);
    expect(moment()?.textContent).toBe("This total is yours");
    expect(
      document.querySelector("[data-testid='first-net-worth-progress']"),
    ).toBeNull();
    // Still the same visit: a refresh of the page keeps it.
    rerender({ ...known, total: 1500 });
    expect(moment()).not.toBeNull();

    act(() => root?.unmount());
    roots.length = 0;
    expect(readFirstNetWorthRecord()).toBe("celebrated");
    mount(known);
    expect(moment()).toBeNull();
  });

  it("stays hidden when the record is already dismissed", () => {
    writeFirstNetWorthRecord("dismissed");
    mount(facts({ hasManualAccount: true }));
    expect(
      document.querySelector("[data-testid='first-net-worth-progress']"),
    ).toBeNull();
  });

  it("leaves the page guide to Einrichten while the total is missing", () => {
    const prior = document.createElement("button");
    prior.type = "button";
    document.body.append(prior);
    prior.focus();

    mount(facts());
    expect(
      document.querySelector("[data-testid='first-net-worth-progress']"),
    ).toBeNull();
    expect(document.activeElement).toBe(prior);
  });

  it("still renders when localStorage is unavailable", () => {
    const original = window.localStorage;
    let reads = 0;
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem: () => {
          reads += 1;
          throw new Error("unavailable");
        },
        setItem: () => {
          throw new Error("unavailable");
        },
        removeItem: () => {
          throw new Error("unavailable");
        },
        clear: () => undefined,
        key: () => null,
        length: 0,
      },
    });

    try {
      expect(() => mount(facts())).not.toThrow();
      expect(
        document.querySelector("[data-testid='first-net-worth-progress']"),
      ).toBeNull();
      expect(reads).toBeGreaterThan(0);
    } finally {
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        value: original,
      });
    }
  });
});
