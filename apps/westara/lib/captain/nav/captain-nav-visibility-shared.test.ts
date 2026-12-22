import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  buildCaptainMobileMoreGroupsTranslated,
  buildCaptainNavGroups,
} from "@/lib/captain/nav/captain-nav";
import type { CaptainNavTranslator } from "@/lib/captain/nav/captain-nav-messages";
import {
  type CaptainNavVisibility,
  omitEmptyCaptainNavGroups,
  resolveCaptainMobileMoreNavGroups,
  resolveCaptainSidebarNavGroups,
} from "@/lib/captain/nav/captain-nav-visibility-shared";

const t: CaptainNavTranslator = (scope, key) => `${scope}.${key}`;

const householdIlliquidOff: CaptainNavVisibility = {
  focus: "household",
  showRadar: false,
  illiquidEnabled: false,
  contractsEnabled: true,
  reportsAllowed: false,
  portemonnaieEnabled: false,
};

/**
 * Desktop groups draw one top border when groupIndex > 0.
 * An empty group in the middle would add a second rule with nothing under it.
 */
function sidebarDividerIndexes(
  groups: { items: readonly unknown[] }[],
): number[] {
  return groups.flatMap((group, index) =>
    index > 0 && group.items.length > 0 ? [index] : [],
  );
}

function expectSingleDividers(groups: { items: readonly unknown[] }[]) {
  expect(groups.every((group) => group.items.length > 0)).toBe(true);
  expect(sidebarDividerIndexes(groups)).toEqual(
    groups.slice(1).map((_, index) => index + 1),
  );
}

describe("resolveCaptainSidebarNavGroups", () => {
  const built = buildCaptainNavGroups(t);

  it("drops the empty Anlagen group when household focus has illiquid off", () => {
    const groups = resolveCaptainSidebarNavGroups(built, householdIlliquidOff);
    expect(groups.map((group) => group.id)).toEqual(["command", "household"]);
    expect(groups.some((group) => group.id === "portfolio")).toBe(false);
    expectSingleDividers(groups);
    expect(sidebarDividerIndexes(groups)).toEqual([1]);
  });

  it("keeps Anlagen and the illiquid item when that module is on", () => {
    const groups = resolveCaptainSidebarNavGroups(built, {
      ...householdIlliquidOff,
      illiquidEnabled: true,
    });
    const portfolio = groups.find((group) => group.id === "portfolio");
    expect(portfolio?.label).toBe("groups.portfolio");
    expect(portfolio?.items.map((item) => item.href)).toEqual([
      "/accounts?view=illiquid",
    ]);
    expect(groups.map((group) => group.id)).toEqual([
      "command",
      "portfolio",
      "household",
    ]);
    expectSingleDividers(groups);
  });

  it("keeps household when contracts are off and does not drop command", () => {
    const groups = resolveCaptainSidebarNavGroups(built, {
      ...householdIlliquidOff,
      contractsEnabled: false,
    });
    const household = groups.find((group) => group.id === "household");
    expect(household?.items.map((item) => item.href)).toEqual([
      "/budget/spend",
      "/budget",
      "/budget/goals",
      "/budget/intelligence",
      "/budget/rules",
    ]);
    expect(groups[0]?.id).toBe("command");
    expectSingleDividers(groups);
  });

  it("places Portemonnaie under Ausgaben when a wallet exists", () => {
    const groups = resolveCaptainSidebarNavGroups(built, {
      ...householdIlliquidOff,
      portemonnaieEnabled: true,
    });
    const household = groups.find((group) => group.id === "household");
    expect(household?.items.map((item) => item.href)).toEqual([
      "/budget/spend",
      "/cash",
      "/budget/contracts",
      "/budget",
      "/budget/goals",
      "/budget/intelligence",
      "/budget/rules",
    ]);
  });
});

describe("resolveCaptainMobileMoreNavGroups", () => {
  const built = buildCaptainMobileMoreGroupsTranslated(t);

  it("drops the empty Anlagen group on the mobile more sheet", () => {
    const groups = resolveCaptainMobileMoreNavGroups(
      built,
      householdIlliquidOff,
    );
    expect(groups.map((group) => group.id)).toEqual(["command", "household"]);
    expect(
      groups
        .find((group) => group.id === "command")
        ?.items.map((item) => item.href),
    ).toEqual(["/bridge/wealth", "/bridge/household", "/accounts"]);
    expect(groups.some((group) => group.id === "portfolio")).toBe(false);
    expectSingleDividers(groups);
    expect(sidebarDividerIndexes(groups)).toEqual([1]);
  });

  it("keeps Anlagen › illiquid on mobile more when the module is on", () => {
    const groups = resolveCaptainMobileMoreNavGroups(built, {
      ...householdIlliquidOff,
      illiquidEnabled: true,
    });
    expect(groups.map((group) => group.id)).toEqual([
      "command",
      "household",
      "portfolio",
    ]);
    expect(
      groups
        .find((group) => group.id === "portfolio")
        ?.items.map((item) => item.href),
    ).toEqual(["/accounts?view=illiquid"]);
    expectSingleDividers(groups);
  });
});

describe("omitEmptyCaptainNavGroups", () => {
  it("removes a sandwiched empty group so only one divider remains", () => {
    const groups = omitEmptyCaptainNavGroups([
      { id: "command", items: [{ href: "/bridge" }] },
      { id: "portfolio", items: [] },
      { id: "household", items: [{ href: "/budget" }] },
    ]);
    expect(groups.map((group) => group.id)).toEqual(["command", "household"]);
    expect(sidebarDividerIndexes(groups)).toEqual([1]);
  });

  it("does not leave a leading divider when the first group was empty", () => {
    const groups = omitEmptyCaptainNavGroups([
      { id: "portfolio", items: [] },
      { id: "household", items: [{ href: "/budget" }] },
    ]);
    expect(groups.map((group) => group.id)).toEqual(["household"]);
    expect(sidebarDividerIndexes(groups)).toEqual([]);
  });
});

describe("nav wiring", () => {
  it("sends desktop groups and the mobile more sheet through the same drop", () => {
    const hook = readFileSync(
      path.join(process.cwd(), "hooks/use-captain-nav.ts"),
      "utf8",
    );
    const drawer = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/captain-mobile-nav-drawer.tsx",
      ),
      "utf8",
    );
    expect(hook).toContain("resolveCaptainSidebarNavGroups");
    expect(hook).toContain("resolveCaptainMobileMoreNavGroups");
    expect(drawer).toContain("captainMobileMoreGroups.map");
    expect(drawer).toContain("<DrawerNavSection");
  });
});
