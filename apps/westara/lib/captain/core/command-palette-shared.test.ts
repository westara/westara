import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  buildEmptyPaletteLauncherList,
  filterPaletteActionsByQuery,
  isLauncherEligibleRecentId,
  measureMobilePaletteSheetLayout,
  migratePaletteRecentId,
  parsePaletteRecents,
  pushPaletteRecent,
  resolvePaletteVisibleActions,
  scorePaletteActionMatch,
  shouldAcceptPaletteEnter,
  splitPaletteLabelHighlight,
  suggestedPaletteActionIds,
} from "@/lib/captain/core/command-palette-shared";
import pagesCommonDe from "@/lib/i18n/namespace-snippets/pages-common-de.json";

const sample = [
  {
    id: "nav-/bridge",
    label: "Overview",
    group: "Navigate",
    href: "/bridge",
  },
  {
    id: "nav-/fleet",
    label: "Holdings",
    group: "Portfolio",
    href: "/fleet",
  },
  {
    id: "refresh-prices",
    label: "Refresh prices",
    group: "Actions",
    keywords: "refresh",
  },
  {
    id: "open-ai",
    label: "Open AI",
    group: "Actions",
  },
  {
    id: "settings-profile",
    label: "Profile",
    group: "Settings",
  },
  {
    id: "palette-fleet-1",
    label: "Holdings · Broker",
    group: "Accounts",
  },
] as const;

describe("parsePaletteRecents / pushPaletteRecent", () => {
  it("parses valid arrays and ignores junk", () => {
    expect(parsePaletteRecents(null)).toEqual([]);
    expect(parsePaletteRecents('["a","b"]')).toEqual(["a", "b"]);
    expect(parsePaletteRecents("not-json")).toEqual([]);
    expect(parsePaletteRecents('{"x":1}')).toEqual([]);
  });

  it("migrates legacy settings href ids to stable catalog ids", () => {
    expect(migratePaletteRecentId("settings-/settings/profile")).toBe(
      "settings-profile",
    );
    expect(
      parsePaletteRecents(
        JSON.stringify([
          "settings-/settings/profile",
          "settings-/help",
          "open-ai",
          "settings-profile",
        ]),
      ),
    ).toEqual(["settings-profile", "settings-help", "open-ai"]);
  });

  it("prepares recents most-recent-first with cap", () => {
    expect(pushPaletteRecent(["b", "c"], "a", 3)).toEqual(["a", "b", "c"]);
    expect(pushPaletteRecent(["a", "b"], "a", 3)).toEqual(["a", "b"]);
    expect(pushPaletteRecent(["a", "b", "c"], "d", 3)).toEqual(["d", "a", "b"]);
  });
});

describe("suggestedPaletteActionIds", () => {
  it("suggests fleet actions on fleet path (no scan without radar preview)", () => {
    expect(suggestedPaletteActionIds("/fleet")).toContain("refresh-book");
    expect(suggestedPaletteActionIds("/fleet")).not.toContain("scan-fleet");
  });

  it("includes scan-fleet only when radar staff preview is on", () => {
    expect(
      suggestedPaletteActionIds("/fleet", { showRadarPreview: true }),
    ).toContain("scan-fleet");
  });

  it("softens fleet suggestions under household focus", () => {
    expect(
      suggestedPaletteActionIds("/fleet", {
        householdFocus: true,
        showRadarPreview: true,
      }),
    ).not.toContain("scan-fleet");
  });
});

describe("palette chrome — refresh-book", () => {
  it("suggests the book refresh instead of prices-only as the default refresh", () => {
    expect(suggestedPaletteActionIds("/bridge")).toContain("refresh-book");
    expect(suggestedPaletteActionIds("/bridge")).not.toContain(
      "refresh-prices",
    );
    expect(suggestedPaletteActionIds("/fleet")).toContain("refresh-book");
    expect(
      suggestedPaletteActionIds("/fleet", { householdFocus: true }),
    ).toContain("refresh-book");
    expect(suggestedPaletteActionIds("/accounts")).toContain("refresh-book");
  });

  it("Budget still suggests refresh-book as book refresh, not Plan", () => {
    expect(suggestedPaletteActionIds("/budget")).toContain("refresh-book");
    expect(pagesCommonDe.commandPalette.refreshBook).toBe(
      "Kurse und Konten aktualisieren",
    );
    expect(
      pagesCommonDe.commandPalette.refreshBook.toLowerCase(),
    ).not.toContain("plan");
    expect(
      pagesCommonDe.commandPalette.refreshBookBusy.toLowerCase(),
    ).not.toContain("plan");
  });
});

describe("buildEmptyPaletteLauncherList", () => {
  it("orders recents then suggested only (no full primary nav)", () => {
    const list = buildEmptyPaletteLauncherList([...sample], {
      recentIds: ["open-ai"],
      suggestedIds: ["refresh-prices", "missing-id"],
      recentsGroup: "Recents",
      suggestedGroup: "Suggested",
    });
    expect(list.map((a) => a.id)).toEqual(["open-ai", "refresh-prices"]);
    expect(list[0]?.group).toBe("Recents");
    expect(list[1]?.group).toBe("Suggested");
    // Full nav / settings / accounts stay out of empty launcher
    expect(list.some((a) => a.id.startsWith("nav-"))).toBe(false);
    expect(list.some((a) => a.id.startsWith("settings-"))).toBe(false);
    expect(list.some((a) => a.id.startsWith("palette-"))).toBe(false);
  });

  it("caps recents and suggested on the empty launcher", () => {
    const list = buildEmptyPaletteLauncherList([...sample], {
      recentIds: [
        "open-ai",
        "refresh-prices",
        "settings-profile",
        "nav-/bridge",
      ],
      suggestedIds: ["nav-/fleet", "open-ai"],
      recentsGroup: "Recents",
      suggestedGroup: "Suggested",
      recentsMax: 2,
      suggestedMax: 1,
    });
    expect(list.map((a) => a.id)).toEqual([
      "open-ai",
      "refresh-prices",
      "nav-/fleet",
    ]);
  });

  it("skips account-scoped recents on the empty launcher", () => {
    expect(isLauncherEligibleRecentId("palette-fleet-1")).toBe(false);
    expect(isLauncherEligibleRecentId("open-ai")).toBe(true);
    const list = buildEmptyPaletteLauncherList([...sample], {
      recentIds: ["palette-fleet-1", "open-ai"],
      suggestedIds: [],
      recentsGroup: "Recents",
      suggestedGroup: "Suggested",
    });
    expect(list.map((a) => a.id)[0]).toBe("open-ai");
    expect(list.some((a) => a.id.startsWith("palette-"))).toBe(false);
  });

  it("falls back to anchor nav ids when recents and suggested are empty", () => {
    const list = buildEmptyPaletteLauncherList([...sample], {
      recentIds: [],
      suggestedIds: [],
      recentsGroup: "Recents",
      suggestedGroup: "Suggested",
      fallbackIds: ["nav-/bridge", "nav-/fleet", "missing"],
    });
    expect(list.map((a) => a.id)).toEqual(["nav-/bridge", "nav-/fleet"]);
    expect(list[0]?.group).toBe("Navigate");
  });
});

describe("shouldAcceptPaletteEnter", () => {
  it("always accepts on desktop when results exist", () => {
    expect(
      shouldAcceptPaletteEnter({
        isMobile: false,
        keyboardHighlight: false,
        resultCount: 3,
      }),
    ).toBe(true);
  });

  it("on mobile requires keyboard highlight or a single result", () => {
    expect(
      shouldAcceptPaletteEnter({
        isMobile: true,
        keyboardHighlight: false,
        resultCount: 3,
      }),
    ).toBe(false);
    expect(
      shouldAcceptPaletteEnter({
        isMobile: true,
        keyboardHighlight: true,
        resultCount: 3,
      }),
    ).toBe(true);
    expect(
      shouldAcceptPaletteEnter({
        isMobile: true,
        keyboardHighlight: false,
        resultCount: 1,
      }),
    ).toBe(true);
    expect(
      shouldAcceptPaletteEnter({
        isMobile: true,
        keyboardHighlight: false,
        resultCount: 0,
      }),
    ).toBe(false);
  });
});

describe("filter / resolve", () => {
  it("ranks prefix matches above contains", () => {
    const ranked = filterPaletteActionsByQuery(
      [
        { id: "a", label: "Refresh later", group: "X" },
        { id: "b", label: "Refresh prices", group: "X" },
        { id: "c", label: "Do refresh", group: "X" },
      ],
      "refresh",
    );
    expect(
      ranked
        .map((a) => a.id)
        .slice(0, 2)
        .sort(),
    ).toEqual(["a", "b"]);
    expect(ranked[2]?.id).toBe("c");
  });

  it("filters by label when query present", () => {
    const hits = filterPaletteActionsByQuery([...sample], "refresh");
    expect(hits.map((a) => a.id)).toEqual(["refresh-prices"]);
  });

  it("uses launcher when query empty and full filter when typing", () => {
    const empty = resolvePaletteVisibleActions([...sample], "", {
      recentIds: [],
      suggestedIds: ["open-ai"],
      recentsGroup: "Recents",
      suggestedGroup: "Suggested",
    });
    expect(empty.map((a) => a.id)).toEqual(["open-ai"]);

    const typed = resolvePaletteVisibleActions([...sample], "profile", {
      recentIds: [],
      suggestedIds: ["open-ai"],
      recentsGroup: "Recents",
      suggestedGroup: "Suggested",
    });
    expect(typed.map((a) => a.id)).toEqual(["settings-profile"]);
  });
});

describe("scorePaletteActionMatch / splitPaletteLabelHighlight", () => {
  it("scores exact highest", () => {
    const action = { id: "x", label: "Overview", group: "Navigate" };
    expect(scorePaletteActionMatch(action, "overview")).toBe(1000);
    expect(scorePaletteActionMatch(action, "over")).toBe(900);
    expect(scorePaletteActionMatch(action, "zzz")).toBeNull();
  });

  it("splits label for highlight", () => {
    expect(splitPaletteLabelHighlight("Verlauf", "lauf")).toEqual([
      { text: "Ver", match: false, key: "0-n" },
      { text: "lauf", match: true, key: "3-m" },
    ]);
    expect(splitPaletteLabelHighlight("Overview", "")).toEqual([
      { text: "Overview", match: false, key: "0-n" },
    ]);
  });
});

describe("measureMobilePaletteSheetLayout", () => {
  it("keeps sheet above the keyboard via bottom inset", () => {
    // Layout 800; visual 400 starting at y=0 → 400px keyboard at bottom
    const layout = measureMobilePaletteSheetLayout({
      innerHeight: 800,
      visualViewport: { height: 400, offsetTop: 0 },
      fillRatio: 0.6,
    });
    expect(layout.bottomPx).toBe(400);
    expect(layout.maxHeightPx).toBe(Math.round(400 * 0.6));
  });

  it("uses zero bottom inset when keyboard is closed", () => {
    const layout = measureMobilePaletteSheetLayout({
      innerHeight: 800,
      visualViewport: { height: 800, offsetTop: 0 },
    });
    expect(layout.bottomPx).toBe(0);
    // Default fill ~60% of visual height (compact quick-search)
    expect(layout.maxHeightPx).toBe(Math.round(800 * 0.6));
  });
});

describe("command palette account booking", () => {
  it("routes per-account view and add through hub ledger helpers", () => {
    const source = readFileSync(
      path.join(process.cwd(), "components/captain/command-palette.tsx"),
      "utf8",
    );
    expect(source).toContain("accountManualBookingAction");
    expect(source).toContain("accountHubLedgerViewHref");
    expect(source).toContain("hasEtoroConnect");
  });
});
