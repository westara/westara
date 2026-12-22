import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const globalsCssSource = readFileSync(
  path.join(process.cwd(), "app/globals.css"),
  "utf8",
);

const sheetSource = readFileSync(
  path.join(process.cwd(), "components/captain/fleet/fleet-position-sheet.tsx"),
  "utf8",
);

function fleetPwaBlock(css: string): string {
  const marker = "captain-fleet-position-sheet-pwa";
  const start = css.lastIndexOf(marker);
  expect(start).toBeGreaterThan(-1);
  return css.slice(start);
}

describe("fleet position sheet PWA chrome", () => {
  const block = fleetPwaBlock(globalsCssSource);

  it("pins the phone sheet with 100dvh below the status bar", () => {
    expect(block).toContain("100dvh");
    expect(block).toContain("env(safe-area-inset-top, 0px)");
    expect(block).not.toContain("100vh");
    expect(block).not.toContain("96dvh");
    expect(block).toContain("max-height: none");
  });

  it("keeps safe-area custom properties unset in the stylesheet", () => {
    expect(globalsCssSource).not.toMatch(/--captain-sheet-safe-top\s*:/);
    expect(globalsCssSource).not.toMatch(/--captain-sheet-safe-bottom\s*:/);
    expect(block).toContain(
      "var(--captain-sheet-safe-top, env(safe-area-inset-top, 0px))",
    );
    expect(block).toContain(
      "var(--captain-sheet-safe-bottom, env(safe-area-inset-bottom, 0px))",
    );
  });

  it("forces a flat phone header and overlay so the status-bar frost cannot return", () => {
    expect(block).toMatch(
      /\.captain-fleet-position-sheet \.captain-fleet-position-sheet-header \{[^}]*backdrop-filter:\s*none/,
    );
    expect(block).toMatch(
      /\.captain-fleet-position-sheet \.captain-fleet-position-sheet-header \{[^}]*-webkit-backdrop-filter:\s*none/,
    );
    expect(block).toMatch(
      /\.captain-fleet-position-sheet-overlay \{[^}]*backdrop-filter:\s*none/,
    );
    expect(block).toMatch(
      /\.captain-fleet-position-sheet-overlay \{[^}]*-webkit-backdrop-filter:\s*none/,
    );
    expect(block).toContain("mask-image: none");
    expect(block).toContain("-webkit-mask-image: none");
    expect(block).toMatch(
      /\.captain-fleet-position-sheet-header \{[^}]*background-color:\s*var\(--card\)/,
    );
  });

  it("wraps ticker lines and pads the footer only inside the phone query", () => {
    const mediaAt = block.indexOf("@media (max-width: 767px)");
    expect(mediaAt).toBeGreaterThan(-1);
    const before = block.slice(0, mediaAt);
    const phone = block.slice(mediaAt);
    // Sheet-scoped flex may sit above the query (mid-dot gap on the desktop
    // drawer). An unscoped identity rule, and any wrap, may not.
    expect(before).not.toMatch(/^\s*\.captain-position-identity \{/m);
    expect(before).not.toMatch(/flex-wrap:\s*wrap\s*;/);
    expect(before).not.toContain("captain-trade-impact-strip");
    expect(phone).toMatch(/^\s*\.captain-position-identity \{/m);
    expect(phone).toMatch(
      /\.captain-fleet-position-sheet \.captain-position-identity \{[^}]*flex-wrap:\s*wrap\s*;/,
    );
    expect(phone).toContain(
      "var(--captain-sheet-safe-bottom, env(safe-area-inset-bottom, 0px))",
    );
  });

  it("lets the footer own the home-indicator pad and zeros the sheet pad", () => {
    expect(block).toContain("env(safe-area-inset-bottom, 0px)");
    expect(globalsCssSource).toMatch(
      /\[data-slot="sheet-content"\]\.captain-fleet-position-sheet\[data-side="bottom"\][\s\S]*?padding-bottom:\s*0\s*!important/,
    );
  });

  it("keeps header frost on the desktop sheet only", () => {
    expect(sheetSource).toContain("captain-fleet-position-sheet-header");
    expect(sheetSource).toContain("md:backdrop-blur-md");
    expect(sheetSource).toContain("captain-fleet-position-sheet-overlay");
    expect(sheetSource).not.toMatch(/[^:\w-]backdrop-blur/);
  });
});
