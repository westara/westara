/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act, createElement, type ReactNode, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { refresh, confirmAll, patch, remove, writeCookie } = vi.hoisted(() => ({
  refresh: vi.fn(),
  confirmAll: vi.fn(),
  patch: vi.fn(),
  remove: vi.fn(),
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
// The form itself has its own tests: here only what it hands back.
vi.mock("next/dynamic", () => ({
  default:
    () =>
    (form: {
      row: { id: string };
      onSaved: (input: { displayName: string }) => void;
      onDeleted: () => void;
      onOpenChange: (open: boolean) => void;
    }) =>
      createElement(
        "div",
        { "data-testid": "contract-form", "data-row": form.row.id },
        createElement(
          "button",
          {
            type: "button",
            onClick: () => form.onSaved({ displayName: "Musik" }),
          },
          "Formular sichern",
        ),
        createElement(
          "button",
          { type: "button", onClick: form.onDeleted },
          "Formular löschen",
        ),
        createElement(
          "button",
          { type: "button", onClick: () => form.onOpenChange(false) },
          "Formular schließen",
        ),
      ),
}));
vi.mock("@/lib/captain/contracts/contracts-api-client", () => ({
  confirmHouseholdContractsClient: confirmAll,
  patchHouseholdContractClient: patch,
  deleteHouseholdContractClient: remove,
}));
vi.mock("@/lib/captain/bridge/bridge-home-client", () => ({
  writeBridgeHomeCookie: writeCookie,
}));
vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ toastCaptainError: vi.fn() }),
}));

import { BridgeContractsFoundNotice } from "@/components/captain/bridge/bridge-contracts-found-notice";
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

function Page(props: { found: BridgeContractsFound; later?: string | null }) {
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
        <BridgeContractsFoundNotice
          found={data.found}
          later={props.later ?? null}
          person={null}
          fixedMonthly={data.monthly}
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

const line = () => host.querySelector("section");
const lineText = () => line()?.textContent?.replaceAll(/[\u00a0\u202f]/g, " ");
const review = () => press("Prüfen");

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

describe("BridgeContractsFoundNotice", () => {
  it("asks in one line, and shows the payments only behind Prüfen", async () => {
    await show();
    expect(line()?.querySelector("h3")?.textContent).toBe(
      "Sind das 3 Verträge?",
    );
    expect(lineText()).toContain("1.212,35 €");
    expect(text()).not.toContain("Streaming");
    expect(button("3 Verträge bestätigen")).toBeUndefined();
    // A notice, not one more card of the dashboard.
    expect(line()?.className).toBe("bridge-contracts-notice");
    await review();
    expect(text()).toContain("Streaming");
    expect(text()).toContain("Vierteljährlich");
    expect(text()).toContain("18,36 € im Monat");
    expect(button("3 Verträge bestätigen")?.className).toContain(
      "captain-gold-cta",
    );
  });

  it("names the payment when it is the only one", async () => {
    await show({ found: { ...found, rows: [found.rows[2]] } });
    expect(line()?.querySelector("h3")?.textContent).toBe(
      "Ist das ein Vertrag?",
    );
    expect(lineText()).toContain("Streaming · ");
    expect(lineText()).toContain("13,99 € im Monat");
  });

  it("confirms exactly the rows listed and answers in the same line", async () => {
    confirmAll.mockResolvedValue(3);
    await show();
    await review();
    await press("3 Verträge bestätigen");
    expect(confirmAll).toHaveBeenCalledWith(["rent", "tv", "stream"], null);
    expect(refresh).toHaveBeenCalledTimes(1);

    await act(async () => serve({ ...found, rows: [] }, 1212.35));
    expect(lineText()).toContain("3 Verträge bestätigt");
    expect(lineText()).toContain("Fixkosten im Monat");
    expect(lineText()).toContain("1.212,35 €");
    expect(line()?.querySelector("a")?.getAttribute("href")).toBe(
      "/budget/contracts",
    );
    // The pressed button is gone: the keyboard goes on from the answer.
    expect(line()?.contains(document.activeElement)).toBe(true);

    // Something new later asks again, but its list does not open by itself.
    const internet = contract("net", "Internet", 44.95);
    await act(async () => serve({ ...found, rows: [internet] }));
    expect(lineText()).toContain("Ist das ein Vertrag?");
    expect(button("Vertrag bestätigen")).toBeUndefined();
  });

  it("keeps every suggestion when the save fails, and tries again", async () => {
    confirmAll.mockRejectedValueOnce(new Error("offline"));
    await show();
    await review();
    await press("3 Verträge bestätigen");
    expect(document.querySelector("[role='alert']")?.textContent).toContain(
      "Das hat nicht geklappt. Alle 3 Vorschläge sind noch da.",
    );
    expect(text()).toContain("Streaming");
    expect(refresh).not.toHaveBeenCalled();
    confirmAll.mockResolvedValueOnce(3);
    await press("Noch einmal versuchen");
    expect(confirmAll).toHaveBeenCalledTimes(2);
    expect(document.querySelector("[role='alert']")).toBeNull();
  });

  it("loads the list again when it changed elsewhere", async () => {
    confirmAll.mockRejectedValue(
      new CaptainFetchError("gone", { status: 409, body: null }),
    );
    await show();
    await review();
    await press("3 Verträge bestätigen");
    expect(text()).toContain("Deine Vorschläge haben sich gerade geändert.");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(button("3 Verträge bestätigen")).toBeDefined();
  });

  it("takes one off the list, leaves it out of the yes, and puts it back", async () => {
    patch.mockResolvedValue({});
    confirmAll.mockResolvedValue(2);
    await show();
    await review();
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
    // Small gold text: the readable gold, not the one for large figures.
    expect(
      [...document.querySelectorAll("button")].find(
        (button) => button.textContent === "Rückgängig",
      )?.className,
    ).toContain("text-[var(--gold-text)]");
    await press("Rückgängig");
    expect(patch).toHaveBeenLastCalledWith(
      "stream",
      { status: "suggested" },
      null,
    );
    expect(text()).toContain("1.212,35 €");
    // The pressed button is gone: the keyboard stays in the list.
    expect(
      document.activeElement?.closest("[data-slot='sheet-content']"),
    ).not.toBeNull();
    await press("Streaming");
    await press("Kein Vertrag");
    await press("2 Verträge bestätigen");
    expect(confirmAll).toHaveBeenCalledWith(["rent", "tv"], null);
  });

  it("opens one to correct it, and saves, deletes or closes", async () => {
    const form = () => document.querySelector("[data-testid=contract-form]");
    const edit = async () => {
      await press("Streaming");
      await press("Name oder Betrag ändern");
      expect(form()?.getAttribute("data-row")).toBe("stream");
    };
    await show();
    await review();
    await edit();
    await press("Formular schließen");
    expect(form()).toBeNull();
    expect(refresh).not.toHaveBeenCalled();

    // A failed save keeps the form and what was typed in it.
    patch.mockRejectedValueOnce(new Error("offline"));
    await edit();
    await press("Formular sichern");
    expect(form()).not.toBeNull();
    expect(refresh).not.toHaveBeenCalled();
    patch.mockResolvedValueOnce({});
    await press("Formular sichern");
    expect(patch).toHaveBeenLastCalledWith(
      "stream",
      { displayName: "Musik" },
      null,
    );
    expect(form()).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(1);

    remove.mockResolvedValueOnce(undefined);
    await edit();
    await press("Formular löschen");
    expect(remove).toHaveBeenCalledWith("stream", null);
    expect(form()).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(2);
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
    expect(lineText()).toContain("Sind das 4 Verträge?");
  });

  it("gives the keyboard back to Prüfen after a look at a row", async () => {
    const settle = () =>
      act(async () => {
        await new Promise((done) => setTimeout(done, 50));
      });
    await show();
    await review();
    await press("Streaming");
    await settle();
    await press("Schließen");
    expect(text()).toContain("Rundfunkbeitrag");
    await settle();
    await press("Schließen");
    await settle();
    expect(document.activeElement).toBe(button("Prüfen"));
    await review();
    await settle();
    await act(async () => {
      [
        ...document.querySelectorAll<HTMLElement>(
          "[data-slot='sheet-content'] button",
        ),
      ]
        .find((b) => b.textContent === "Später")
        ?.click();
    });
    await settle();
    expect(line()).toBeNull();
    expect(document.activeElement?.id).toBe("main-content");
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
    expect(lineText()).toContain("Sind das 2 Verträge?");
    expect(lineText()).not.toMatch(/\d,\d\d/);
  });

  it("prints no amount while amounts are hidden", async () => {
    writeBridgeWealthAmountsHidden(true);
    await show();
    expect(text()).not.toMatch(/\d,\d\d/);
    await review();
    expect(text()).not.toMatch(/\d,\d\d/);
    await press("Streaming");
    expect(text()).not.toMatch(/\d,\d\d/);
  });

  it("answers a no to the last one in the line, with a way back", async () => {
    patch.mockResolvedValue({});
    await show({ found: { ...found, rows: [found.rows[2]] } });
    await review();
    await press("Streaming");
    await press("Kein Vertrag");
    await press("Schließen");
    expect(lineText()).toContain("Streaming ist kein Vertrag.");
    await act(async () => {
      line()?.querySelector("button")?.click();
    });
    expect(patch).toHaveBeenLastCalledWith(
      "stream",
      { status: "suggested" },
      null,
    );
    expect(lineText()).toContain("Ist das ein Vertrag?");
  });
});
