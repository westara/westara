import { describe, expect, it } from "vitest";

import mcpDe from "@/lib/i18n/namespace-snippets/mcp-de.json";
import mcpEn from "@/lib/i18n/namespace-snippets/mcp-en.json";

import type { McpHouseholdBookingScope } from "./mcp-data-filters";
import {
  MCP_ILLIQUID_MASKED_CATEGORY,
  MCP_ILLIQUID_MASKED_NAME,
  MCP_ILLIQUID_PREFERENCE_OFF_NOTE,
  MCP_ILLIQUID_PREFERENCE_OFF_NOTE_DE,
  type McpIlliquidAssetSource,
  mcpIlliquidPreferenceOffPage,
  mcpIlliquidPublicCategory,
  projectMcpIlliquidAssets,
} from "./mcp-illiquid-shared";

const scope: McpHouseholdBookingScope = {
  actorUserId: "marco",
  householdId: "hh-1",
  memberUserIds: ["marco", "ada"],
};

function asset(
  overrides: Partial<McpIlliquidAssetSource> &
    Pick<McpIlliquidAssetSource, "id">,
): McpIlliquidAssetSource {
  return {
    userId: "marco",
    householdId: "hh-1",
    name: "Wohnhaus",
    attribution: "mine",
    accountType: "home",
    illiquidMeta: null,
    nativeCurrency: "EUR",
    isActive: true,
    statementBook: false,
    yourValue: 250_000,
    ...overrides,
  };
}

describe("list_illiquid_assets projection", () => {
  it("returns own and joint assets and drops partner, Fonds, and notes", () => {
    const page = projectMcpIlliquidAssets({
      scope,
      limit: 20,
      assets: [
        asset({
          id: "own",
          name: "E2E Haus",
          yourValue: "250000.00",
        }),
        asset({
          id: "joint",
          userId: "ada",
          name: "Gemeinsames Auto",
          accountType: "vehicle",
          attribution: "joint",
          yourValue: 12_000,
        }),
        asset({
          id: "land",
          name: "Wiese",
          illiquidMeta: { siteKind: "land", landUse: "grass" },
          yourValue: 80_000,
        }),
        asset({
          id: "other",
          name: "Uhr",
          accountType: "valuable",
          illiquidMeta: { itemKind: "misc", miscKind: "jewelry" },
          yourValue: 400,
        }),
        asset({
          id: "property",
          name: "Altbau",
          accountType: "property",
          yourValue: 10,
        }),
        asset({
          id: "partner",
          userId: "ada",
          name: "E2E Partner House",
          attribution: "partner",
          yourValue: 9,
        }),
        asset({
          id: "ada-mine",
          userId: "ada",
          name: "Ada eigen",
          attribution: "mine",
          yourValue: 4,
        }),
        asset({
          id: "fonds",
          name: "E2E Fonds",
          accountType: "bank_portfolio",
          statementBook: true,
          yourValue: 80,
        }),
        asset({
          id: "sealed-fonds",
          name: "Statement home",
          statementBook: true,
          yourValue: 1,
        }),
        asset({
          id: "unset",
          name: "Ohne Wert",
          accountType: "vehicle",
          yourValue: null,
        }),
      ],
    });

    expect(page.truncated).toBe(false);
    expect(page.total).toBe(6);
    expect(page.assets.map((row) => row.id)).toEqual([
      "property",
      "own",
      "land",
      "other",
      "unset",
      "joint",
    ]);
    expect(page.assets.find((row) => row.id === "own")).toEqual({
      id: "own",
      name: "E2E Haus",
      category: "home",
      value: 250_000,
      currency: "EUR",
      ownership: "own",
    });
    expect(page.assets.find((row) => row.id === "joint")).toMatchObject({
      category: "vehicle",
      ownership: "joint",
      value: 12_000,
    });
    expect(page.assets.find((row) => row.id === "land")?.category).toBe("land");
    expect(page.assets.find((row) => row.id === "other")?.category).toBe(
      "misc",
    );
    expect(page.assets.find((row) => row.id === "property")?.category).toBe(
      "home",
    );
    expect(page.assets.find((row) => row.id === "unset")?.value).toBeNull();
    const text = JSON.stringify(page);
    expect(text).not.toContain("E2E Partner House");
    expect(text).not.toContain("E2E Fonds");
    expect(text).not.toContain("Ada eigen");
    expect(text).not.toContain("notes");
    expect(text).not.toContain("jewelry");
    expect(text).not.toContain("grass");
    expect(Object.keys(page.assets[0] ?? {}).sort()).toEqual([
      "category",
      "currency",
      "id",
      "name",
      "ownership",
      "value",
    ]);
  });

  it("returns an empty list when every row is out", () => {
    const page = projectMcpIlliquidAssets({
      scope,
      limit: 20,
      assets: [
        asset({
          id: "fonds",
          name: "E2E Fonds",
          accountType: "bank_portfolio",
          statementBook: true,
        }),
      ],
    });
    expect(page).toEqual({ assets: [], truncated: false, total: 0 });
  });

  it("masks an Art. 9 name and category and still shows the value", () => {
    const own = asset({
      id: "health",
      name: "Krankenkasse",
      yourValue: 12.5,
    });
    const joint = asset({
      id: "joint-health",
      userId: "ada",
      name: "Gewerkschaft",
      attribution: "joint",
      accountType: "vehicle",
      yourValue: 8,
    });
    const masked = projectMcpIlliquidAssets({
      scope,
      limit: 20,
      assets: [own, joint],
    });
    expect(masked.assets.map((row) => row.name)).toEqual([
      MCP_ILLIQUID_MASKED_NAME,
      MCP_ILLIQUID_MASKED_NAME,
    ]);
    expect(masked.assets.map((row) => row.value)).toEqual([12.5, 8]);
    expect(masked.assets.map((row) => row.category)).toEqual([
      "home",
      "vehicle",
    ]);

    const unmasked = projectMcpIlliquidAssets({
      scope,
      limit: 20,
      unmaskOwn: true,
      assets: [own, joint],
    });
    expect(unmasked.assets.find((row) => row.id === "health")?.name).toBe(
      "Krankenkasse",
    );
    expect(unmasked.assets.find((row) => row.id === "joint-health")?.name).toBe(
      MCP_ILLIQUID_MASKED_NAME,
    );

    expect(
      mcpIlliquidPublicCategory({
        category: "Gewerkschaft",
        userId: "marco",
        actorUserId: "marco",
        attribution: "mine",
        unmaskOwn: false,
      }),
    ).toBe(MCP_ILLIQUID_MASKED_CATEGORY);
    expect(
      mcpIlliquidPublicCategory({
        category: "Gewerkschaft",
        userId: "ada",
        actorUserId: "marco",
        attribution: "joint",
        unmaskOwn: true,
      }),
    ).toBe(MCP_ILLIQUID_MASKED_CATEGORY);
  });

  it("masks a name that did not decrypt", () => {
    const page = projectMcpIlliquidAssets({
      scope,
      limit: 20,
      assets: [
        asset({
          id: "sealed",
          name: "enc:book:v1:cipher",
          rawName: "enc:book:v1:cipher",
          yourValue: 3,
        }),
      ],
    });
    expect(page.assets[0]?.name).toBe(MCP_ILLIQUID_MASKED_NAME);
    expect(page.assets[0]?.value).toBe(3);
    expect(JSON.stringify(page)).not.toContain("cipher");
  });

  it("caps the page after the visibility filter", () => {
    const page = projectMcpIlliquidAssets({
      scope,
      limit: 1,
      assets: [
        asset({ id: "a", name: "Alpha" }),
        asset({ id: "b", name: "Beta", accountType: "vehicle" }),
        asset({
          id: "hidden",
          userId: "ada",
          attribution: "partner",
          name: "Hidden",
        }),
      ],
    });
    expect(page.truncated).toBe(true);
    expect(page.total).toBe(2);
    expect(page.assets).toHaveLength(1);
  });
});

describe("list_illiquid_assets preference off", () => {
  it("returns an empty list and a clear note", () => {
    const page = mcpIlliquidPreferenceOffPage("Art. 9 note", "en");
    expect(page).toEqual({
      assets: [],
      note: "Art. 9 note",
      preferenceNote: MCP_ILLIQUID_PREFERENCE_OFF_NOTE,
      truncated: false,
      total: 0,
    });
    expect(page.preferenceNote).not.toMatch(/\d/);
    expect(JSON.stringify(page)).not.toContain("notes");
    expect(
      mcpIlliquidPreferenceOffPage("Hinweis", "de-DE").preferenceNote,
    ).toBe(MCP_ILLIQUID_PREFERENCE_OFF_NOTE_DE);
  });
});

describe("illiquid consent copy", () => {
  it("uses the approved one-liner on the scope tick", () => {
    expect(mcpDe.mcp.scopeHints["6"]).toBe("Name, Kategorie, Wert und Besitz.");
    expect(mcpEn.mcp.scopeHints["6"]).toBe(
      "Name, category, value and ownership.",
    );
    expect(mcpDe.mcp.scopeIlliquid).toBe("Sachwerte");
    expect(mcpEn.mcp.scopeIlliquid).toBe("Illiquid assets");
  });
});
