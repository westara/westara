/** @vitest-environment happy-dom */
import { NextIntlClientProvider } from "next-intl";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BridgeCashflowOverview } from "@/components/captain/bridge/bridge-cashflow-overview";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { buildBridgeCashflowOverviewPair } from "@/lib/captain/bridge/bridge-cashflow-overview-shared";
import { writeBridgeWealthAmountsHidden } from "@/lib/captain/bridge/bridge-wealth-privacy-shared";
import messages from "@/messages/de.json";

vi.mock("@/components/captain/explain-number-link", () => ({
  ExplainNumberLink: () => null,
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];
const members = ["Alle", "Ich", "Lena", "Mia", "Paul"];

function FamilyHeader({ compact = false, solo = false }) {
  const [person, setPerson] = useState("Alle");
  return (
    <CaptainPageShell
      rhythm="bridge"
      title="Guten Tag, Jan"
      compact={compact}
      showDescription
      description={"Haushalt \u201eFamilie Sommer\u201c \u00b7 Stand heute"}
      titleBadge={
        solo ? null : (
          <div className="household-person-filter">
            <SegmentedControl
              aria-label="Person"
              className="w-auto max-w-full captain-segmented--calm"
              options={members.map((label) => ({ value: label, label }))}
              value={person}
              onChange={setPerson}
            />
          </div>
        )
      }
    >
      <div data-content="">VERM\u00d6GEN</div>
    </CaptainPageShell>
  );
}

function cashflowPair({ previous = true, empty = false, net = 2400.23 } = {}) {
  const month = (month: number, monthLabel: string, netActual: number) => ({
    year: 2026,
    month,
    monthLabel,
    incomeActual: empty ? 0 : 6000,
    expenseActual: empty ? 0 : 6000 - netActual,
    netActual: empty ? 0 : netActual,
    incomePlanned: 0,
    expensePlanned: 0,
  });
  return buildBridgeCashflowOverviewPair({
    hasHousehold: true,
    current: month(11, "November", net),
    previous: previous ? month(10, "Oktober", 1165.43) : null,
    now: new Date(),
    timeZone: "Europe/Berlin",
  });
}

function mount(content: React.ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale="de"
        messages={messages}
        timeZone="Europe/Berlin"
      >
        {content}
      </NextIntlClientProvider>,
    ),
  );
  return host;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-06T12:00:00+01:00"));
  localStorage.clear();
  sessionStorage.clear();
  writeBridgeWealthAmountsHidden(false);
});
afterEach(() => {
  for (const root of roots) act(() => root.unmount());
  roots.length = 0;
  document.body.replaceChildren();
  localStorage.clear();
  sessionStorage.clear();
  vi.useRealTimers();
});

describe("adopted phone overview", () => {
  it.each([false, true])(
    "keeps greeting, member controls, household context, content in DOM order (compact=%s)",
    (compact) => {
      const host = mount(<FamilyHeader compact={compact} />);
      const title = host.querySelector("h1");
      const filter = host.querySelector("fieldset");
      const context = host.querySelector(".captain-page-header__titles p");
      const content = host.querySelector("[data-content]");
      expect(title?.textContent).toBe("Guten Tag, Jan");
      expect(
        [...host.querySelectorAll("fieldset button")].map(
          (button) => button.textContent,
        ),
      ).toEqual(members);
      expect(
        title?.parentElement?.classList.contains(
          "captain-page-header__title-line--bridge",
        ),
      ).toBe(true);
      expect(
        (title?.compareDocumentPosition(filter as Node) ?? 0) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        (filter?.compareDocumentPosition(context as Node) ?? 0) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        (context?.compareDocumentPosition(content as Node) ?? 0) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      act(() =>
        host.querySelectorAll<HTMLButtonElement>("fieldset button")[2].click(),
      );
      expect(host.querySelector('[aria-pressed="true"]')?.textContent).toBe(
        "Lena",
      );
    },
  );

  it("leaves solo headers readable without a dead filter", () => {
    const host = mount(<FamilyHeader solo />);
    expect(host.querySelector("fieldset")).toBeNull();
    expect(host.querySelector("h1")?.textContent).toBe("Guten Tag, Jan");
    expect(host.textContent).toContain("Stand heute");
  });

  it("does not apply the phone bridge stack to product headers", () => {
    const host = mount(
      <CaptainPageShell title="Konten">
        <p>Konten</p>
      </CaptainPageShell>,
    );
    expect(
      host.querySelector(".captain-page-header__title-line--bridge"),
    ).toBeNull();
    expect(host.querySelector(".captain-page-header--band")).not.toBeNull();
  });

  it("keeps title/month and the real period selector together, updating Saldo and its scoped link", () => {
    const host = mount(
      <BridgeCashflowOverview pair={cashflowPair()} person="me" />,
    );
    const heading = () =>
      host
        .querySelector("#bridge-cashflow-heading")
        ?.textContent?.replace(/\s+/g, " ");
    // The Haushalt page title names the book; the row names the month
    // (dashboard, 2026-12-20).
    expect(heading()).toContain("November 2026");
    // Mockup E (2026-12-21): the hero's Saldo is the one big number.
    const net = () => host.querySelector(".bridge-hh-hero__net");
    expect(net()?.textContent).toContain("2.400,23");
    const buttons = [
      ...host.querySelectorAll<HTMLButtonElement>(".bridge-mode-toggle button"),
    ];
    expect(buttons.map((button) => button.textContent)).toEqual([
      "Vormonat",
      "Dieser Monat",
    ]);
    act(() => buttons[0].click());
    expect(heading()).toContain("Oktober");
    expect(net()?.textContent).toContain("1.165,43");
    expect(
      net()?.querySelector("a")?.getAttribute("href") ??
        net()?.getAttribute("href"),
    ).toContain("person=me");
    expect(
      host
        .querySelector("[data-bridge-cashflow]")
        ?.getAttribute("data-bridge-cashflow-period"),
    ).toBe("previous");
    act(() => buttons[1].click());
    expect(heading()).toContain("November");
    expect(net()?.textContent).toContain("2.400,23");
    // One Saldo, and Einnahmen / Ausgaben as the two flow rows.
    expect(host.querySelectorAll(".bridge-hh-hero__net")).toHaveLength(1);
    expect(host.querySelectorAll(".bridge-hh-hero__flow-row")).toHaveLength(2);
  });

  it("keeps the promoted Saldo masked when privacy is enabled", () => {
    const host = mount(<BridgeCashflowOverview pair={cashflowPair()} />);
    act(() => writeBridgeWealthAmountsHidden(true));
    for (const kind of ["net", "income"]) {
      const tile = host.querySelector(
        kind === "net"
          ? ".bridge-hh-hero__net"
          : '.bridge-hh-hero__flow-row[data-flow="income"] .bridge-hh-hero__flow-num',
      );
      expect(
        tile?.querySelector('.bridge-wealth-hero__mask[aria-hidden="true"]'),
      ).not.toBeNull();
      expect(tile?.querySelector(".captain-amount")).toBeNull();
      // Eye on: the screen reader hears “Betrag ausgeblendet”, not the amount.
      expect(tile?.querySelector(".sr-only")?.textContent).toBe(
        "Betrag ausgeblendet",
      );
      expect(tile?.textContent).not.toContain(
        kind === "net" ? "2.400,23" : "6.000,00",
      );
    }
  });

  it("does not invent a month selector when previous actuals are absent", () => {
    const host = mount(
      <BridgeCashflowOverview pair={cashflowPair({ previous: false })} />,
    );
    expect(host.querySelector(".bridge-mode-toggle")).toBeNull();
    expect(host.querySelector(".bridge-hh-hero__net")).not.toBeNull();
  });

  it("keeps the existing empty state instead of a misleading zero hero", () => {
    const host = mount(
      <BridgeCashflowOverview pair={cashflowPair({ empty: true })} />,
    );
    expect(host.querySelector(".bridge-cashflow-empty")).not.toBeNull();
    expect(host.querySelector(".bridge-hh-hero__net")).toBeNull();
    expect(
      host.querySelector(".bridge-hh-empty-month a")?.getAttribute("href"),
    ).toContain("/budget");
  });

  it("keeps every card's place in an empty month", () => {
    const host = mount(
      <BridgeCashflowOverview
        pair={cashflowPair({ empty: true })}
        sideSlot={<p>Sparziele</p>}
      />,
    );
    expect(
      host.querySelector(".bridge-hh-empty-month a")?.getAttribute("href"),
    ).toBe("/budget/spend?create=1");
    expect(
      host.querySelector('[data-row="where"] [data-figure="categories"]'),
    ).not.toBeNull();
    const last = host.querySelector('[data-row="trend"][data-split="1"]');
    expect(last?.querySelector('[data-figure="spending"]')).not.toBeNull();
    expect(last?.querySelector(".bridge-hh-row__side")?.textContent).toBe(
      "Sparziele",
    );
  });

  it.each([-125, 0])(
    "keeps signed/zero values and real links without creating a second Saldo (%s)",
    (net) => {
      const host = mount(
        <BridgeCashflowOverview
          pair={cashflowPair({ previous: false, net })}
        />,
      );
      expect(host.querySelectorAll(".bridge-hh-hero__net")).toHaveLength(1);
      const value =
        host.querySelector(".bridge-hh-hero__net")?.textContent ?? "";
      expect(value).toContain(net === 0 ? "0,00" : "125,00");
      // Saldo, Einnahmen and Ausgaben each open their bookings.
      expect(
        host.querySelectorAll(".bridge-hh-hero a").length,
      ).toBeGreaterThanOrEqual(3);
    },
  );
});
