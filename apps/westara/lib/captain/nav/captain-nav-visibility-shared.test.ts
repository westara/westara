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

  it("shows Sachwerte in household focus when on, and hides it when off", () => {
    const moduleOn = { ...householdIlliquidOff, illiquidEnabled: true };
    const householdOn = resolveCaptainSidebarNavGroups(built, moduleOn);
    expect(householdOn.map((group) => group.id)).toEqual([
      "command",
      "household",
    ]);
    expect(
      householdOn
        .find((group) => group.id === "household")
        ?.items.map((item) => item.href),
    ).toContain("/accounts?view=illiquid");
    expectSingleDividers(householdOn);

    const householdOff = resolveCaptainSidebarNavGroups(
      built,
      householdIlliquidOff,
    );
    expect(
      householdOff.flatMap((group) => group.items.map((item) => item.href)),
    ).not.toContain("/accounts?view=illiquid");

    const all = resolveCaptainSidebarNavGroups(built, {
      ...moduleOn,
      focus: "unified",
    });
    expect(
      all
        .find((group) => group.id === "portfolio")
        ?.items.map((item) => item.href),
    ).toContain("/accounts?view=illiquid");
    expectSingleDividers(all);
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
      "/reports",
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
      "/reports",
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
    ).toEqual(["/bridge/household", "/accounts"]);
    expect(groups.some((group) => group.id === "portfolio")).toBe(false);
    expectSingleDividers(groups);
    expect(sidebarDividerIndexes(groups)).toEqual([1]);
  });

  it("shows Sachwerte on mobile more in household focus when on, and hides it when off", () => {
    const moduleOn = { ...householdIlliquidOff, illiquidEnabled: true };
    const householdOn = resolveCaptainMobileMoreNavGroups(built, moduleOn);
    expect(householdOn.map((group) => group.id)).toEqual([
      "command",
      "household",
    ]);
    expect(
      householdOn
        .find((group) => group.id === "household")
        ?.items.map((item) => item.href),
    ).toContain("/accounts?view=illiquid");
    expectSingleDividers(householdOn);

    const householdOff = resolveCaptainMobileMoreNavGroups(
      built,
      householdIlliquidOff,
    );
    expect(
      householdOff.flatMap((group) => group.items.map((item) => item.href)),
    ).not.toContain("/accounts?view=illiquid");

    const all = resolveCaptainMobileMoreNavGroups(built, {
      ...moduleOn,
      focus: "unified",
    });
    expect(
      all
        .find((group) => group.id === "portfolio")
        ?.items.map((item) => item.href),
    ).toContain("/accounts?view=illiquid");
    expectSingleDividers(all);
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
