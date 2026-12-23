/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act, createElement, type ReactNode, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { refresh, confirmAll, patch, writeCookie } = vi.hoisted(() => ({
  refresh: vi.fn(),
  confirmAll: vi.fn(),
  patch: vi.fn(),
  writeCookie: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children?: ReactNode;
  }) => createElement("a", { href, ...rest }, children),
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/lib/captain/contracts/contracts-api-client", () => ({
  confirmHouseholdContractsClient: confirmAll,
  patchHouseholdContractClient: patch,
  deleteHouseholdContractClient: vi.fn(),
}));
vi.mock("@/lib/captain/bridge/bridge-home-client", () => ({
  writeBridgeHomeCookie: writeCookie,
}));
vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ toastCaptainError: vi.fn() }),
}));

import { BridgeContractsFoundCard } from "@/components/captain/bridge/bridge-contracts-found-card";
import { CaptainFetchError } from "@/lib/api/captain-fetch-shared";
import {
  type BridgeContractsFound,
  contractsLaterValue,
} from "@/lib/captain/bridge/bridge-contracts-found-shared";
import { writeBridgeWealthAmountsHidden } from "@/lib/captain/bridge/bridge-wealth-privacy-shared";
import type { HouseholdContractRow } from "@/lib/captain/contracts/contracts-shared";
import de from "@/messages/de.json";

const contract = (
  id: string,
  displayName: string,
  lastAmount: number,
  over: Partial<HouseholdContractRow> = {},
) => ({
  row: {
    id,
    userId: "owner",
    displayName,
    lastAmount,
    currency: "EUR",
    cadence: "monthly",
    status: "suggested",
    category: "Subscriptions",
    evidenceBookings: ["2026-12-15", "2026-11-16", "2026-10-15"].map(
      (date) => ({
        id: `${id}-${date}`,
        date,
        payee: displayName,
        amount: lastAmount,
        flow: "expense",
      }),
    ),
    createdAt: "2026-12-22T10:00:00.000Z",
    ...over,
  } as HouseholdContractRow,
  monthly: lastAmount / (over.cadence === "quarterly" ? 3 : 1),
});
const found: BridgeContractsFound = {
  ownerId: "11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  tooShort: null,
  rows: [
    contract("rent", "Miete", 1180),
    contract("tv", "Rundfunkbeitrag", 55.08, { cadence: "quarterly" }),
    contract("stream", "Streaming", 13.99),
  ],
};

let root: Root;
let host: HTMLDivElement;
let serve: (next: BridgeContractsFound, monthly?: number) => void;

function Page(props: {
  found: BridgeContractsFound;
  later?: string | null;
  quietCta?: boolean;
}) {
  const [data, setData] = useState<{
    found: BridgeContractsFound;
    monthly: number | null;
  }>({ found: props.found, monthly: null });
  useEffect(() => {
    serve = (next, monthly) =>
      setData({ found: next, monthly: monthly ?? null });
  }, []);
  return (
    <NextIntlClientProvider locale="de" timeZone="Europe/Berlin" messages={de}>
      <main id="main-content" tabIndex={-1}>
        <BridgeContractsFoundCard
          found={data.found}
          later={props.later ?? null}
          person={null}
          quietCta={props.quietCta}
          fixedMonthly={data.monthly}
          next={
            data.monthly != null ? { amount: 1180, dueIso: "2027-01-01" } : null
          }
          nextName={null}
        />
      </main>
    </NextIntlClientProvider>
  );
}

const show = (props: Partial<Parameters<typeof Page>[0]> = {}) =>
  act(async () => root.render(<Page found={found} {...props} />));
const text = () =>
  document.body.textContent?.replaceAll(/[\u00a0\u202f]/g, " ") ?? "";
const button = (label: string) =>
  [...document.querySelectorAll("button")].find((b) =>
    b.textContent?.includes(label),
  );
const press = (label: string) =>
  act(async () => {
    const target = button(label);
    if (!target) throw new Error(`no button ${label}`);
    target.focus();
    target.click();
  });

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T12:00:00Z") });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  writeBridgeWealthAmountsHidden(false);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("BridgeContractsFoundCard", () => {
  it("adds up a month and confirms exactly the rows on the card", async () => {
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
    confirmAll.mockResolvedValue(3);
    await show();
    expect(text()).toContain("3 regelmäßige Zahlungen gefunden");
    expect(text()).toContain("1.212,35 €");
    expect(text()).toContain("Vierteljährlich");
    expect(text()).toContain("18,36 € im Monat");
    await press("3 Verträge bestätigen");
    expect(confirmAll).toHaveBeenCalledWith(["rent", "tv", "stream"], null);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(scrolled).not.toHaveBeenCalled();

    await act(async () => serve({ ...found, rows: [] }, 1212.35));
    expect(text()).toContain("Fixkosten im Monat");
    expect(text()).toContain("1.212,35 €");
    expect(text()).toContain("3 Verträge bestätigt");
    expect(text()).toContain("Nächste Abbuchung");
    expect(text()).toContain("1. Januar 2027");
    expect(host.querySelector("a")?.getAttribute("href")).toBe(
      "/budget/contracts",
    );
    expect(document.activeElement).toBe(host.querySelector("section"));
    // The button was below a long list: the answer comes back on screen.
    expect(scrolled.mock.contexts).toEqual([host.querySelector("section")]);
  });

  it("keeps every suggestion when the save fails, and tries again", async () => {
    confirmAll.mockRejectedValueOnce(new Error("offline"));
    await show();
    await press("3 Verträge bestätigen");
    expect(host.querySelector("[role='alert']")?.textContent).toBe(
      "Das hat nicht geklappt. Alle 3 Vorschläge sind noch da.",
    );
    expect(text()).toContain("Streaming");
    expect(refresh).not.toHaveBeenCalled();
    confirmAll.mockResolvedValueOnce(3);
    await press("Noch einmal versuchen");
    expect(confirmAll).toHaveBeenCalledTimes(2);
    expect(host.querySelector("[role='alert']")).toBeNull();
  });

  it("loads the list again when it changed elsewhere", async () => {
    confirmAll.mockRejectedValue(
      new CaptainFetchError("gone", { status: 409, body: null }),
    );
    await show();
    await press("3 Verträge bestätigen");
    expect(text()).toContain("Deine Vorschläge haben sich gerade geändert.");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(button("3 Verträge bestätigen")).toBeDefined();
  });

  it("takes one off the list, leaves it out of the yes, and puts it back", async () => {
    patch.mockResolvedValue({});
    confirmAll.mockResolvedValue(2);
    await show();
    await press("Streaming");
    expect(text()).toContain("13,99 € jeden Monat");
    expect(text()).toContain(
      "Westara hat 3 Abbuchungen im Abstand von einem Monat gefunden.",
    );
    expect(text()).toContain("16. November");
    await press("Kein Vertrag");
    expect(patch).toHaveBeenLastCalledWith(
      "stream",
      { status: "rejected" },
      null,
    );
    expect(text()).toContain("Streaming ist kein Vertrag.");
    expect(text()).toContain("1.198,36 €");
    await press("Rückgängig");
    expect(patch).toHaveBeenLastCalledWith(
      "stream",
      { status: "suggested" },
      null,
    );
    expect(text()).toContain("1.212,35 €");
    // The pressed button is gone: the keyboard goes on from the card.
    expect(document.activeElement).toBe(host.querySelector("section"));
    await press("Streaming");
    await press("Kein Vertrag");
    await press("2 Verträge bestätigen");
    expect(confirmAll).toHaveBeenCalledWith(["rent", "tv"], null);
  });

  it("stays away after Later and comes back for something new", async () => {
    await show();
    await press("Später");
    expect(writeCookie).toHaveBeenCalledWith(
      "captain_contracts_later",
      contractsLaterValue(found),
    );
    expect(host.querySelector("section")).toBeNull();
    expect(document.activeElement?.id).toBe("main-content");
    const internet = contract("net", "Internet", 44.95, {
      createdAt: "2026-12-23T10:00:00.000Z",
    });
    await act(async () => serve({ ...found, rows: [...found.rows, internet] }));
    expect(text()).toContain("4 regelmäßige Zahlungen gefunden");
  });

  it("does not show what the cookie already put off", async () => {
    await show({ later: contractsLaterValue(found) });
    expect(host.querySelector("section")).toBeNull();
  });

  it("explains a file that is too short and asks for an older one", async () => {
    await show({
      found: {
        ...found,
        rows: [],
        tooShort: { from: "2026-12-01", to: "2026-12-18" },
      },
    });
    expect(text()).toContain("Noch keine gefunden");
    expect(text()).toContain("1. Dezember bis 18. Dezember");
    expect(host.querySelector("a")?.getAttribute("href")).toBe(
      "/budget/spend?import=1",
    );
  });

  it("names no sum when one row has none", async () => {
    await show({
      found: {
        ...found,
        rows: [found.rows[0], { ...found.rows[1], monthly: null }],
      },
    });
    expect(text()).toContain("2 regelmäßige Zahlungen gefunden");
    expect(host.querySelector("h3 + p")?.textContent).toBe(
      "Öffne eine Zeile, wenn etwas nicht stimmt",
    );
  });

  it("prints no amount while amounts are hidden", async () => {
    writeBridgeWealthAmountsHidden(true);
    await show();
    await press("Streaming");
    expect(text()).not.toMatch(/\d,\d\d/);
  });

  it("leaves the gold button to a card that asks first", async () => {
    await show({ quietCta: true });
    expect(button("3 Verträge bestätigen")?.className).not.toContain(
      "captain-gold-cta",
    );
    await act(async () => root.unmount());
    root = createRoot(host);
    await show();
    expect(button("3 Verträge bestätigen")?.className).toContain(
      "captain-gold-cta",
    );
  });
});
