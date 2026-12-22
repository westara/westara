import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const globalsCss = readFileSync(
  path.join(process.cwd(), "app/globals.css"),
  "utf8",
);

const skeletonSource = readFileSync(
  path.join(process.cwd(), "components/ui/skeleton.tsx"),
  "utf8",
);

const userMenuSource = readFileSync(
  path.join(process.cwd(), "components/captain/sidebar-user-menu.tsx"),
  "utf8",
);

describe("motion feel regressions", () => {
  it("does not ship ambient infinite pulses on product chrome", () => {
    expect(globalsCss).not.toMatch(/radar-badge-pulse/);
    expect(globalsCss).not.toMatch(/budget-trend-halo/);
    expect(globalsCss).not.toMatch(/braiins-sparkline-live/);
  });

  it("keeps one quiet skeleton sheen and stops it for reduced motion", () => {
    expect(skeletonSource).not.toContain("animate-pulse");
    expect(skeletonSource).toContain('data-slot="skeleton"');
    expect(globalsCss).toMatch(/@keyframes captain-skeleton-sheen/);
    expect(globalsCss).not.toMatch(/captain-skeleton-shimmer/);
    expect(globalsCss).toMatch(
      /@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\[data-slot="skeleton"\]::after/,
    );
    expect(globalsCss).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\[data-slot="skeleton"\]::after \{\s*content:\s*none !important;/,
    );
  });

  it("keeps captain-touch press as scale, not dim", () => {
    expect(globalsCss).toMatch(
      /\.captain-touch:active:not\(:disabled\)\s*\{\s*transform:\s*scale\(0\.98\)/,
    );
  });

  it("gates frosted chrome for reduced transparency", () => {
    expect(globalsCss).toMatch(/prefers-reduced-transparency:\s*reduce/);
    expect(globalsCss).toMatch(/\.captain-bar--calm/);
    expect(globalsCss).toMatch(/\.captain-mobile-nav/);
  });

  it("does not throw drag sheets fully off-screen on CSS close", () => {
    expect(globalsCss).not.toMatch(
      /\[data-slot="sheet-content"\]\[data-dismiss="drag"\]\[data-side="(?:bottom|top)"\]\[data-ending-style\][\s\S]{0,80}translateY\(-?100%\)/,
    );
  });

  it("fades command palette / fade sheets without a slide", () => {
    expect(globalsCss).toMatch(
      /\[data-slot="sheet-content"\]\[data-motion="fade"\]\[data-starting-style\]/,
    );
  });

  it("keeps enter/stagger tokens aligned with UI_GUIDELINES", () => {
    expect(globalsCss).toMatch(/--duration-captain-enter:\s*320ms/);
    expect(globalsCss).toMatch(/--duration-captain-stagger:\s*48ms/);
    expect(globalsCss).not.toMatch(/--duration-captain-enter:\s*360ms/);
    expect(globalsCss).not.toMatch(/--duration-captain-stagger:\s*56ms/);
  });

  it("keeps segmented active fill until the sliding thumb is measured", () => {
    expect(globalsCss).toMatch(
      /\.captain-segmented\[data-sliding-thumb="true"\]\[data-thumb-ready="true"\]\s+\.captain-segmented-item\[data-active="true"\]/,
    );
    expect(globalsCss).not.toMatch(
      /\.captain-segmented\[data-sliding-thumb="true"\]\s+\.captain-segmented-item\[data-active="true"\]/,
    );
  });

  it("lets a sliding lens shrink inside a narrow column", () => {
    const control = globalsCss.match(
      /\.captain-segmented\[data-sliding-thumb="true"\]\s*\{[^}]*\}/,
    )?.[0];
    expect(control).toBeTruthy();
    expect(control).toContain("max-width: 100%");
    expect(control).toContain("min-width: 0");
    expect(control).toContain("flex-wrap: nowrap");

    const items = globalsCss
      .match(
        /\.captain-segmented\[data-sliding-thumb="true"\] \.captain-segmented-item\s*\{[^}]*\}/g,
      )
      ?.find((block) => block.includes("flex: 1 1 0"));
    expect(items).toContain("flex: 1 1 0");
    expect(items).toContain("min-width: 0");
    expect(items).toContain("overflow: hidden");
    expect(items).toContain("text-overflow: ellipsis");
    expect(items).toContain("white-space: nowrap");
    expect(globalsCss).toMatch(
      /\.captain-segmented\[data-sliding-thumb="true"\]:not\(\.w-auto\)\s+\.captain-segmented-item__label\s*\{[^}]*white-space:\s*normal/,
    );

    expect(globalsCss).not.toContain(
      '.captain-trade-form .captain-segmented[data-sliding-thumb="true"]',
    );
    expect(globalsCss).not.toContain("min-width: max-content");
  });

  it("lets account tracks shrink without clipping long localized labels", () => {
    const track = globalsCss.match(
      /\.captain-account-menu \.captain-account-segment\s*\{[^}]*\}/,
    )?.[0];
    expect(track).toContain("flex-wrap: wrap");
    expect(track).toContain("min-width: 0");
    const items = globalsCss.match(
      /\.captain-account-menu \.captain-account-segment \.captain-segmented-item\s*\{[^}]*\}/,
    )?.[0];
    expect(items).toContain("min-width: 0");
    expect(items).toContain("height: auto");
    expect(items).toContain("min-height: 2rem");
    expect(items).toContain("white-space: normal");
    expect(items).toContain("overflow-wrap: anywhere");
    expect(items).toContain("overflow: visible");
    // Alles / Haushalt / Vermögen share one row in a sidebar-wide panel.
    expect(items).toContain("padding: 0 0.25rem");
    expect(items).toContain("border-width: 0");
    expect(items).toContain("letter-spacing: 0");
    expect(globalsCss).toMatch(
      /\.captain-account-menu \.captain-account-theme\s*\{[^}]*flex-wrap:\s*nowrap/,
    );
    // Safari sizes a flex fieldset to ~one item; the icon track needs an
    // explicit width (a utility, so it replaces ThemeToggle's w-full).
    expect(userMenuSource).toContain(
      "captain-account-theme--icons w-[calc(6.5rem+2px)]",
    );
  });

  it("keeps desktop account menu rows compact and fallback scrollbars quiet", () => {
    expect(globalsCss).toMatch(
      /\.captain-account-menu-panel \[data-slot="dropdown-menu-item"\],\s*\.captain-account-menu-panel \[data-slot="dropdown-menu-sub-trigger"\]\s*\{[^}]*min-height:\s*2rem;[^}]*height:\s*2rem;/,
    );
    expect(globalsCss).toMatch(
      /\.captain-account-menu-panel::-webkit-scrollbar\s*\{[^}]*width:\s*4px;/,
    );
    expect(globalsCss).toMatch(
      /\.captain-account-menu-panel::-webkit-scrollbar-track\s*\{[^}]*background:\s*transparent;/,
    );
  });

  it("keeps the mail gallery lens inside a 390px column", () => {
    expect(globalsCss).toMatch(
      /\.email-preview-gallery \.captain-segmented\[data-sliding-thumb="true"\]\s*\{[^}]*display:\s*flex;[^}]*min-width:\s*0;/,
    );
    expect(globalsCss).toMatch(
      /\.email-preview-gallery\s+\.captain-segmented\[data-sliding-thumb="true"\]\s+\.captain-segmented-item\s*\{[^}]*flex:\s*1 1 0;[^}]*min-width:\s*0;/,
    );
  });
});
