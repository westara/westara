import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildHelpFaqSections,
  type HelpContentPayload,
} from "@captain/marketing-shared/help-content-shared";
import { describe, expect, it } from "vitest";
import {
  helpArticleArt,
  helpSectionArt,
  helpTopicsMissingArt,
} from "@/lib/captain/help/help-illustrations-shared";
import { noticeArt } from "@/lib/captain/notices/notice-art-shared";
import {
  ILLUSTRATION_GROUP,
  ILLUSTRATION_NAMES,
  ILLUSTRATION_ROOT_ID,
  illustrationSrc,
} from "./illustration-shared";

const illustrationsDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../public/illustrations",
);

describe("app illustrations", () => {
  it("ships a light and dark svg for every name, with no text", () => {
    for (const name of ILLUSTRATION_NAMES) {
      const group = ILLUSTRATION_GROUP[name];
      const dir = join(illustrationsDir, group);
      const files = readdirSync(dir);
      expect(files, name).toContain(`${name}-light.svg`);
      expect(files, name).toContain(`${name}-dark.svg`);
      for (const theme of ["light", "dark"] as const) {
        const svg = readFileSync(join(dir, `${name}-${theme}.svg`), "utf8");
        expect(svg, `${name}-${theme}`).not.toMatch(/<text[\s>]/);
        expect(illustrationSrc(name, theme)).toBe(
          `/illustrations/${group}/${name}-${theme}.svg`,
        );
      }
    }
  });

  it("lets every palette colour the paper", () => {
    const css = readFileSync(
      join(illustrationsDir, "../../app/globals.css"),
      "utf8",
    );
    const used = new Set<string>();
    for (const name of ILLUSTRATION_NAMES) {
      for (const theme of ["light", "dark"] as const) {
        const file = join(
          illustrationsDir,
          ILLUSTRATION_GROUP[name],
          `${name}-${theme}.svg`,
        );
        const svg = readFileSync(file, "utf8");
        expect(svg, file).toContain(`<svg id="${ILLUSTRATION_ROOT_ID}"`);
        // A bare brown would stay brown in Deep Ocean.
        expect(svg, file).not.toMatch(
          /="#(?:F1E5CF|E8D9BE|D8C5A3|C1AA82|A58C66|94806B|7A6753|5D4C3D|46382C|382D23)"/i,
        );
        for (const [, tone] of svg.matchAll(/var\((--art-[a-z0-9-]+),#/g)) {
          if (tone) used.add(tone);
        }
      }
    }
    expect(used.size).toBe(13);
    for (const palette of ["rose", "deep-ocean", "graphit", "salbei"]) {
      const start = css.indexOf(
        `html[data-palette="${palette}"] {\n  --art-day-1`,
      );
      expect(start, palette).toBeGreaterThan(-1);
      const block = css.slice(start, css.indexOf("}", start));
      for (const tone of used) {
        expect(block, `${palette} ${tone}`).toContain(`${tone}: #`);
      }
    }
  });

  it("maps help cards and notice art onto those names", () => {
    expect(helpSectionArt("start")).toBe("erste-schritte");
    expect(helpSectionArt("privacy")).toBe("datenschutz");
    expect(helpSectionArt("household")).toBe("budget");
    expect(helpSectionArt("contracts")).toBe("vertraege");
    expect(helpSectionArt("ais")).toBe("open-banking");
    expect(helpSectionArt("portfolio")).toBe("aktiendepot");
    expect(helpSectionArt("accounts")).toBe("konten");
    expect(helpSectionArt("illiquid")).toBe("sachwerte");
    expect(helpSectionArt("calculators")).toBe("sparen");
    expect(helpSectionArt("import")).toBe("import");
    expect(helpSectionArt("prices")).toBe("live-kurse");
    expect(helpSectionArt("ai")).toBe("westara-fragen");
    expect(helpSectionArt("mcp")).toBe("ki-clients");
    expect(helpSectionArt("radar")).toBe("beobachtung");
    expect(helpSectionArt("currency")).toBe("waehrungen");
    expect(helpSectionArt("bitcoin")).toBe("bitcoin");
    expect(helpSectionArt("selfhost")).toBe("selfhost");
    expect(helpSectionArt("advanced")).toBeNull();
    expect(helpArticleArt("household-savings-goals")).toBe("sparen");
    expect(noticeArt("sync")).toBe("sync-problem");
    expect(noticeArt("reauth")).toBe("security");
    expect(noticeArt("budgetPace")).toBe("budget-warning");
    expect(noticeArt("newRecurring")).toBe("contract-renewal");
    expect(noticeArt("file")).toBe("new-report");
    expect(noticeArt("payment")).toBeNull();
  });

  it("matches the product topic grid to learn files and names the gaps", () => {
    const contentDir = join(
      dirname(fileURLToPath(import.meta.url)),
      "../../../../../packages/marketing-shared/content",
    );
    for (const locale of ["en", "de"] as const) {
      const payload = JSON.parse(
        readFileSync(join(contentDir, `help-${locale}.json`), "utf8"),
      ) as HelpContentPayload;
      const ids = productHelpTopicIds(payload);
      expect(ids, locale).toHaveLength(17);
      expect(helpTopicsMissingArt(ids), locale).toEqual([]);
      for (const id of ids) {
        const art = helpSectionArt(id);
        if (!art) continue;
        expect(ILLUSTRATION_NAMES, id).toContain(art);
        expect(ILLUSTRATION_GROUP[art], id).toBe("learn");
      }
    }
  });
});

function productHelpTopicIds(payload: HelpContentPayload): string[] {
  const ids: string[] = [];
  for (const productMode of ["saas", "sovereign"] as const) {
    for (const section of buildHelpFaqSections(payload, {
      surface: "product",
      depth: "all",
      productMode,
      includeLab: false,
    })) {
      if (!ids.includes(section.id)) ids.push(section.id);
    }
  }
  return ids;
}
