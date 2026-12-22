import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { CAPTAIN_MARK_PALETTES } from "@/lib/captain/brand/captain-mark-tokens";

const globalsCss = readFileSync(
  path.join(process.cwd(), "app/globals.css"),
  "utf8",
);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getCssBlock(selector: string): string {
  const match = new RegExp(`(?:^|\\n)\\s*${escapeRegex(selector)}\\s*\\{`).exec(
    globalsCss,
  );
  if (!match) return "";

  const open = globalsCss.indexOf("{", match.index);
  if (open === -1) return "";

  let depth = 0;
  for (let index = open; index < globalsCss.length; index++) {
    const char = globalsCss[index];
    if (char === "{") depth++;
    if (char === "}") depth--;
    if (depth === 0) return globalsCss.slice(open + 1, index);
  }

  return "";
}

describe("theme css regressions", () => {
  it("keeps sidebar/card shadow alpha tokens concrete", () => {
    const rootBlock = getCssBlock(":root");
    const darkBlock = getCssBlock(".dark");

    for (const token of [
      "--foreground-3",
      "--foreground-4",
      "--foreground-6",
      "--foreground-8",
      "--foreground-10",
      "--border-80",
      "--border-85",
    ]) {
      expect(rootBlock).toContain(token);
      expect(darkBlock).toContain(token);
    }

    expect(rootBlock).not.toContain("color-mix(in oklch, var(--foreground)");
    expect(darkBlock).not.toContain("color-mix(in oklch, var(--foreground)");
  });

  it("keeps reports calm chrome on theme tokens (dark-mode safe)", () => {
    const reportsKpi = getCssBlock(".reports-kpi");
    const reportsTabs = getCssBlock(".reports-tabs");
    const fleetCalm = getCssBlock(".fleet-table-shell--calm");

    expect(reportsTabs).toContain("var(--border)");
    expect(reportsKpi).toContain("var(--background)");
    expect(reportsKpi).toContain("var(--foreground)");
    expect(fleetCalm).toContain("var(--border)");
    expect(globalsCss).toContain(
      ".dark .fleet-kpi-strip .captain-kpi-card:hover",
    );
  });

  it("keeps the captain content area padded independently of individual pages", () => {
    // Collect every `.captain-main { … }` block (phone/md/lg overrides + base).
    const blocks: string[] = [];
    for (const match of globalsCss.matchAll(
      /(?:^|\n)\s*\.captain-main\s*\{/g,
    )) {
      const open = globalsCss.indexOf("{", match.index);
      if (open === -1) continue;
      let depth = 0;
      for (let index = open; index < globalsCss.length; index++) {
        const char = globalsCss[index];
        if (char === "{") depth++;
        if (char === "}") depth--;
        if (depth === 0) {
          blocks.push(globalsCss.slice(open + 1, index));
          break;
        }
      }
    }
    expect(blocks.length).toBeGreaterThanOrEqual(1);

    // Base rule owns all four sides + horizontal safe-area.
    const baseBlock = blocks.find(
      (block) =>
        block.includes("padding-right") && block.includes("padding-left"),
    );
    expect(baseBlock).toBeTruthy();
    expect(baseBlock).toContain("padding-top");
    expect(baseBlock).toContain("padding-bottom");
    expect(baseBlock).toContain("env(safe-area-inset-right");
    expect(baseBlock).toContain("env(safe-area-inset-left");
    // Top safe-area lives on CaptainsBar — never re-apply on main (iPhone PWA gap).
    expect(baseBlock).not.toContain("env(safe-area-inset-top");
    expect(globalsCss).toContain("@media (min-width: 768px)");
    expect(globalsCss).toContain("@media (min-width: 1024px)");

    // Phone main pad must follow base in source order (otherwise base safe-area wins).
    const baseMarker = globalsCss.indexOf(
      "/* ≥md / default: main owns bottom safe-area",
    );
    const phoneMarker = globalsCss.indexOf(
      "Phone main pad — MUST follow the base .captain-main rule",
    );
    expect(baseMarker).toBeGreaterThan(-1);
    expect(phoneMarker).toBeGreaterThan(baseMarker);
  });

  it("keeps Westara mark face/pupil CSS tokens in lockstep with CAPTAIN_MARK_PALETTES", () => {
    const rootBlock = getCssBlock(":root");
    const light = CAPTAIN_MARK_PALETTES.light;
    const dark = CAPTAIN_MARK_PALETTES.dark;

    // Hex colors are case-insensitive in CSS; brand tokens keep #0A2540 canon.
    function expectDecl(css: string, name: string, value: string) {
      const decl = `${name}: ${value}`;
      if (value.startsWith("#")) {
        expect(css.toLowerCase()).toContain(decl.toLowerCase());
        return;
      }
      expect(css).toContain(decl);
    }

    // Day watch lives on :root (first match of getCssBlock(".dark") is the
    // base shadcn block — night mark tokens are in the later captain block).
    expectDecl(rootBlock, "--captain-mark-face", light.face);
    expectDecl(rootBlock, "--captain-mark-pupil", light.pupil);
    expectDecl(rootBlock, "--captain-gold", light.gold);

    expectDecl(globalsCss, "--captain-mark-face", dark.face);
    expectDecl(globalsCss, "--captain-mark-pupil", dark.pupil);
    expectDecl(globalsCss, "--captain-gold", dark.gold);
  });

  it("keeps Profile app-focus as an iOS list on phones, not a select-like pill", () => {
    const unlayeredStart = globalsCss.indexOf("UNLAYERED phone app-focus list");
    expect(unlayeredStart).toBeGreaterThan(-1);
    const unlayeredSlice = globalsCss.slice(
      unlayeredStart,
      unlayeredStart + 4000,
    );

    const desktopAt = unlayeredSlice.indexOf("@media (min-width: 640px)");
    expect(unlayeredSlice).toContain("@media (max-width: 639px)");
    expect(desktopAt).toBeGreaterThan(-1);

    const phoneBlock = unlayeredSlice.slice(0, desktopAt);
    expect(phoneBlock).toContain("flex-direction: column !important");
    expect(phoneBlock).toContain("min-height: 2.75rem !important");
    expect(phoneBlock).toContain(
      "grid-template-columns: 1.5rem minmax(0, 1fr) !important",
    );
    expect(phoneBlock).not.toContain(
      "grid-template-rows: 1.2rem auto auto !important",
    );
    expect(phoneBlock).toMatch(
      /captain-segmented-item--described[\s\S]*min-height:\s*2\.75rem\s*!important/,
    );

    expect(unlayeredSlice.slice(desktopAt)).toContain(
      "grid-template-rows: 1.2rem auto auto !important",
    );

    expect(globalsCss).toMatch(
      /\.captain-focus-cards\.captain-segmented\s*\{[^}]*border:[^}]*!important/,
    );
  });

  it("keeps profile theme segments inside the track", () => {
    const start = globalsCss.indexOf("Profile row segmenteds");
    expect(start).toBeGreaterThan(-1);
    const slice = globalsCss.slice(start, start + 2400);

    expect(slice).toContain("height: auto");
    expect(slice).toContain("min-height: 0");
    expect(slice).toContain("align-self: stretch");
    expect(slice).toContain("box-shadow: 0 1px 1px var(--foreground-4)");

    const coarseAt = slice.indexOf("@media (pointer: coarse)");
    expect(coarseAt).toBeGreaterThan(-1);
    const coarse = slice.slice(coarseAt);
    expect(coarse).toContain("height: 2.75rem");
    expect(coarse).not.toMatch(/height:\s*2\.5rem/);
    expect(coarse).not.toMatch(/min-height:\s*2\.5rem/);
  });

  it("keeps onboarding option cards as iOS rows on phones, stacked only at xl", () => {
    expect(globalsCss).toContain('"mark headline check"');
    expect(globalsCss).toContain('"mark body body"');
    expect(globalsCss).toContain(".onboarding-option-card__title");
    expect(globalsCss).toMatch(
      /@media \(min-width: 1280px\)[\s\S]*?\[data-layout="stacked"\]/,
    );
    const unlayeredStart = globalsCss.indexOf(
      "UNLAYERED onboarding phone rows",
    );
    expect(unlayeredStart).toBeGreaterThan(-1);
    const unlayeredSlice = globalsCss.slice(
      unlayeredStart,
      unlayeredStart + 1800,
    );
    expect(unlayeredSlice).toContain("@media (max-width: 639px)");
    expect(unlayeredSlice).toContain(
      "grid-template-columns: 2.75rem minmax(0, 1fr) auto !important",
    );
    expect(unlayeredSlice).toContain("background: transparent !important");
    expect(unlayeredSlice).not.toContain("@media (min-width: 1280px)");
  });

  it("keeps phone type floors at 767px: sentence-case labels, full-muted meta", () => {
    const labelBlock = getCssBlock(".captain-type-label");
    expect(labelBlock).toMatch(/text-transform:\s*none/);
    expect(labelBlock).not.toMatch(/text-transform:\s*uppercase/);

    const metaBlock = getCssBlock(".captain-type-meta");
    expect(metaBlock).toContain("color: var(--muted-foreground)");

    expect(globalsCss).toMatch(
      /@media \(min-width: 768px\)[\s\S]*?\.captain-type-label\s*\{[\s\S]*?text-transform:\s*uppercase/,
    );
    expect(globalsCss).toContain(
      ".household-person-filter .captain-segmented-item",
    );
    expect(globalsCss).toContain(
      "font-size: max(1rem, clamp(1.0625rem, 4.1vw, 1.5rem))",
    );
    expect(globalsCss).toMatch(
      /\.fleet-kpi-value,\s*\.fleet-kpi-value--bridge\s*\{[\s\S]*?font-size:\s*1\.25rem/,
    );

    const sectionBlock = getCssBlock(".bridge-section-label");
    expect(sectionBlock).toContain("font-size: 1rem");
    expect(sectionBlock).toContain("color: var(--foreground)");

    expect(globalsCss).toContain(".fleet-kpi--bridge .fleet-kpi-label-band");
    expect(globalsCss).not.toContain("min-height: 2lh");
    expect(globalsCss).toMatch(
      /@media \(min-width: 640px\) and \(max-width: 767px\)[\s\S]*?\.fleet-kpi-value--bridge\s*\{[\s\S]*?font-size:\s*1\.5rem/,
    );

    const headerBlock = getCssBlock(".bridge-instrument-header");
    expect(headerBlock).toContain("display: grid");
    expect(headerBlock).toContain('"copy mode"');
    expect(globalsCss).toContain(".bridge-instrument-header__copy");
    expect(globalsCss).not.toContain('"subtitle ."');
    expect(globalsCss).toMatch(
      /\.bridge-chapter--wealth\s*>\s*\.bridge-wealth-instruments\s*\{[\s\S]*?padding-top:\s*1\.75rem/,
    );
    expect(globalsCss).toMatch(
      /@media \(max-width: 767px\)[\s\S]*?\.explain-number-link--icon\s*\{[\s\S]*?display:\s*none/,
    );
    expect(globalsCss).toMatch(
      /\.bridge-allocation-section,\s*\n\s*\.bridge-month-wealth-section,\s*\n\s*\.bridge-cashflow-section,\s*\n\s*\.bridge-recent-activity-section\s*\{[\s\S]*?gap:\s*1rem/,
    );
  });

  it("keeps the shared focus ring a solid offset gold that survives cream", () => {
    const base = getCssBlock(":focus-visible");
    expect(base).toContain("outline: 2px solid var(--captain-gold)");
    expect(base).toContain("outline-offset: 2px");
    expect(base).not.toMatch(/color-mix\([\s\S]*45%/);

    const ring = getCssBlock(".captain-focus-ring:focus-visible");
    expect(ring).toContain("outline: 2px solid var(--captain-gold)");
    expect(ring).toContain("outline-offset: 2px");
    expect(ring).not.toMatch(/outline:\s*none/);

    expect(globalsCss).toContain(
      "Owner: auth soft-glow exception — not the shared captain-focus-ring.",
    );
    expect(globalsCss).toContain(
      "Owner: ask-sheet focus exception — not the shared captain-focus-ring.",
    );
    expect(globalsCss).toContain(
      "Owner: sidebar focus exception — not the shared captain-focus-ring.",
    );
    expect(globalsCss).toContain("components/ui/button.tsx, input.tsx");
  });

  it("wraps H1 Holen chrome at mid-dots so long bank names cannot overflow a phone", () => {
    const headerBlock = getCssBlock(".captain-page-header");
    const pageBlock = getCssBlock(".captain-page");
    const triggerBlock = getCssBlock(
      '.captain-page-chrome-whisper [data-slot="tooltip-trigger"],\n  .captain-page-chrome-whisper__label',
    );
    const segBlock = getCssBlock(".captain-page-chrome-whisper__seg");
    const wrapBlock = getCssBlock(".captain-page-chrome-whisper__seg--wrap");

    expect(pageBlock).toContain("min-width: 0");
    expect(headerBlock).toContain("min-width: 0");
    expect(triggerBlock).toContain("white-space: normal");
    expect(segBlock).toContain("white-space: nowrap");
    expect(wrapBlock).toContain("white-space: normal");
    expect(wrapBlock).toContain("overflow-wrap: break-word");
  });

  it("keeps figure family on .captain-amount and Inter on mixed copy words", () => {
    const amountBlock = getCssBlock(
      ".captain-amount,\n  .captain-amount-chrome",
    );
    expect(amountBlock).toContain(
      "font-family: var(--font-mono), ui-monospace, monospace",
    );
    const copyBlock = getCssBlock(".captain-amount-copy");
    expect(copyBlock).toContain(
      "font-family: var(--font-sans), ui-sans-serif, system-ui, sans-serif",
    );
    expect(copyBlock).toContain("letter-spacing: 0");
  });

  it("loosens caption-size money so grouping dots stay visible outside .fleet-kpi", () => {
    expect(globalsCss).toContain(".captain-type-meta .captain-amount");
    expect(globalsCss).toContain(".captain-type-chrome .captain-amount");
    expect(globalsCss).toContain(".captain-kpi-subline .captain-amount");
    expect(globalsCss).toContain(
      ".captain-bar-kpi-badge__value .captain-amount",
    );
    expect(globalsCss).not.toContain(
      ".fleet-kpi .captain-type-meta .captain-amount-punct--decimal",
    );
    const captionBlock = getCssBlock(
      ".captain-type-meta .captain-amount,\n  .captain-type-meta .captain-amount-figure,\n  .captain-type-meta .captain-amount-digits,\n  .captain-type-chrome .captain-amount,\n  .captain-type-chrome .captain-amount-figure,\n  .captain-type-chrome .captain-amount-digits,\n  .captain-kpi-subline .captain-amount,\n  .captain-kpi-subline .captain-amount-figure,\n  .captain-kpi-subline .captain-amount-digits,\n  .bridge-wealth-pnl .captain-amount,\n  .bridge-wealth-pnl .captain-amount-figure,\n  .bridge-wealth-pnl .captain-amount-digits,\n  .captain-bar-kpi-badge__value .captain-amount,\n  .captain-bar-kpi-badge__value .captain-amount-figure,\n  .captain-bar-kpi-badge__value .captain-amount-digits",
    );
    expect(captionBlock).toContain(
      "font-family: var(--font-mono), ui-monospace, monospace",
    );
    expect(captionBlock).toContain("letter-spacing: 0");
    const groupBlock = getCssBlock(
      ".captain-type-meta .captain-amount-punct--group,\n  .captain-type-chrome .captain-amount-punct--group,\n  .captain-kpi-subline .captain-amount-punct--group,\n  .bridge-wealth-pnl .captain-amount-punct--group,\n  .captain-bar-kpi-badge__value .captain-amount-punct--group",
    );
    expect(groupBlock).toContain("margin-inline-start: -0.02em");
    expect(groupBlock).toContain("margin-inline-end: -0.04em");
    const currencyBlock = getCssBlock(
      ".captain-type-meta .captain-amount-currency,\n  .captain-type-chrome .captain-amount-currency,\n  .captain-kpi-subline .captain-amount-currency,\n  .bridge-wealth-pnl .captain-amount-currency",
    );
    expect(currencyBlock).toContain("margin-inline-start: 0.16em");
    const percentBlock = getCssBlock(
      ".captain-type-meta .captain-amount--percent .captain-amount-currency,\n  .captain-type-chrome .captain-amount--percent .captain-amount-currency,\n  .captain-kpi-subline .captain-amount--percent .captain-amount-currency,\n  .bridge-wealth-pnl .captain-amount--percent .captain-amount-currency",
    );
    expect(percentBlock).toContain("margin-inline-start: 0");
    const barCurrencyBlock = getCssBlock(
      ".captain-bar-kpi-badge__value .captain-amount-currency",
    );
    expect(barCurrencyBlock).toContain("margin-inline-start: 0");
    expect(barCurrencyBlock).toContain("vertical-align: 0.06em");
  });

  it("renders FX whispers through FormattedNumericText without tracking-tight", () => {
    const fx = readFileSync(
      path.join(process.cwd(), "components/captain/fleet/fleet-fx-whisper.tsx"),
      "utf8",
    );
    expect(fx).toContain("FormattedNumericText");
    expect(fx).not.toContain("tracking-tight");
  });

  it("shares one product header rhythm and leaves the wealth Übersicht literals", () => {
    const pageBlock = getCssBlock(".captain-page");
    expect(pageBlock).toContain("--captain-page-header-pad-top: 0.125rem");
    expect(pageBlock).toContain("--captain-page-header-pad-bottom: 0.25rem");
    expect(pageBlock).toContain("--captain-page-header-gap: 0.75rem");
    expect(pageBlock).toContain("--captain-page-header-subline-gap: 0.25rem");
    expect(pageBlock).toContain("--captain-page-header-info-gap: 0.625rem");
    const band = getCssBlock(".captain-page-header--band");
    expect(band).toContain("padding-top: var(--captain-page-header-pad-top)");
    expect(band).toContain(
      "padding-bottom: var(--captain-page-header-pad-bottom)",
    );
    expect(globalsCss).toContain(
      ".bridge-page-shell--wealth .captain-page-header,\n    .bridge-page-shell--wealth .captain-page-header--compact {\n      padding-top: 0.125rem;\n      padding-bottom: 0.25rem;",
    );
  });
});
