import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const captainShellSource = readFileSync(
  path.join(process.cwd(), "components/captain/captain-shell.tsx"),
  "utf8",
);

const rootLayoutSource = readFileSync(
  path.join(process.cwd(), "app/layout.tsx"),
  "utf8",
);

const sidebarSource = readFileSync(
  path.join(process.cwd(), "components/captain/sidebar.tsx"),
  "utf8",
);

const skeletonSource = readFileSync(
  path.join(process.cwd(), "components/ui/skeleton.tsx"),
  "utf8",
);

const globalsCssSource = readFileSync(
  path.join(process.cwd(), "app/globals.css"),
  "utf8",
);

const captainNavSource = readFileSync(
  path.join(process.cwd(), "lib/captain/nav/captain-nav.ts"),
  "utf8",
);

const captainsBarSource = readFileSync(
  path.join(process.cwd(), "components/captain/captains-bar.tsx"),
  "utf8",
);

const mobileNavSource = readFileSync(
  path.join(process.cwd(), "components/captain/captain-mobile-nav.tsx"),
  "utf8",
);

const mobileNavDrawerSource = readFileSync(
  path.join(process.cwd(), "components/captain/captain-mobile-nav-drawer.tsx"),
  "utf8",
);

const appViewportSource = readFileSync(
  path.join(process.cwd(), "hooks/use-captain-app-viewport.ts"),
  "utf8",
);

const cookieBarSource = readFileSync(
  path.join(process.cwd(), "components/captain/cookie-consent-bar.tsx"),
  "utf8",
);

const opsShellSource = readFileSync(
  path.join(process.cwd(), "components/ops/ops-shell.tsx"),
  "utf8",
);

describe("captain shell sidebar regressions", () => {
  it("hydrates from the cookie snapshot — no render-time window branch", () => {
    expect(captainShellSource).toContain("initialSidebarCollapsed");
    expect(captainShellSource).not.toContain("hasSyncedSidebar");
    expect(captainShellSource).not.toMatch(
      /if \(!hasSyncedSidebar && typeof window !== "undefined"\)/,
    );
    const storeSync = captainShellSource.slice(
      captainShellSource.indexOf("useSyncExternalStore("),
      captainShellSource.indexOf("const [aiOpen"),
    );
    expect(storeSync).toContain("() => initialSidebarCollapsed");
    expect(storeSync).not.toContain("typeof window");
    expect(storeSync).not.toContain("resolveCaptainSidebarCollapsedNow()");
  });

  it("reads collapse from the external store — no setState in layout effect", () => {
    expect(captainShellSource).toContain("useSyncExternalStore");
    expect(captainShellSource).toContain("subscribeCaptainSidebarCollapsed");
    expect(captainShellSource).toContain("getCaptainSidebarCollapsedSnapshot");
    expect(captainShellSource).not.toContain("setIsSidebarCollapsed");
    const layoutEffectBody = captainShellSource.match(
      /useLayoutEffect\(\(\) => \{([\s\S]*?)\}, \[\]\);/,
    )?.[1];
    expect(layoutEffectBody).toBeDefined();
    expect(layoutEffectBody).toContain("resolveCaptainSidebarCollapsedNow()");
    expect(layoutEffectBody).toContain(
      "persistCaptainSidebarCollapsedPreference",
    );
    expect(layoutEffectBody).not.toContain("setIsSidebarCollapsed");
  });

  it("bootstraps sidebar collapse without next/script in the React tree", () => {
    expect(rootLayoutSource).toContain("CaptainInlineScript");
    expect(rootLayoutSource).toContain("CAPTAIN_SIDEBAR_BOOTSTRAP_SCRIPT");
    expect(rootLayoutSource).not.toContain("next/script");
    expect(globalsCssSource).toContain(
      'html[data-captain-sidebar-collapsed="1"] .captain-sidebar',
    );
    expect(globalsCssSource).toContain(".captain-sidebar-brand-wordmark");
  });

  it("still reacts to viewport changes after mount", () => {
    expect(captainShellSource).toContain("subscribeCaptainSidebarCollapsed");
    const clientSource = readFileSync(
      path.join(
        process.cwd(),
        "lib/captain/theme/sidebar-preference-client.ts",
      ),
      "utf8",
    );
    expect(clientSource).toContain('addEventListener("resize"');
    expect(clientSource).toContain("notifyCaptainSidebarCollapsedChange");
  });

  it("keeps the app shell viewport-pinned without Tailwind position utilities", () => {
    // Tailwind utilities (relative/fixed/absolute) override @layer components
    // and would un-pin `.captain-app-shell { position: fixed; inset: 0 }`.
    const shellClassLiteral = captainShellSource.match(
      /"captain-app-shell[^"]*"/,
    )?.[0];
    expect(shellClassLiteral).toBeDefined();
    expect(shellClassLiteral).toContain("captain-app-shell");
    expect(shellClassLiteral).not.toMatch(
      /\b(relative|absolute|fixed|sticky)\b/,
    );
    // [^}] already spans newlines — avoid the /s flag (needs ES2018+ target).
    expect(globalsCssSource).toMatch(
      /\.captain-app-shell\s*\{[^}]*position:\s*fixed/,
    );
    expect(globalsCssSource).toMatch(/\.captain-app-shell\s*\{[^}]*inset:\s*0/);
  });

  it("does not reintroduce a shell max-height that floats the tab bar high", () => {
    // max-height: 100% / min(...,100%) undersizes the fixed box on iOS PWA and
    // leaves a dead strip under the tab bar. Oversize is gated in JS only.
    const shellBlock = globalsCssSource.match(
      /\.captain-app-shell\s*\{[^}]+\}/,
    )?.[0];
    expect(shellBlock).toBeDefined();
    expect(shellBlock).toMatch(/max-height:\s*none/);
    expect(shellBlock).not.toMatch(/max-height:\s*100(dvh|%)/);
    expect(shellBlock).toMatch(/min-height:\s*var\(--captain-app-height/);
  });

  it("gives the mobile tab bar sole ownership of bottom safe-area", () => {
    expect(globalsCssSource).toContain("--captain-mobile-home-inset");
    expect(globalsCssSource).toMatch(
      /--captain-mobile-home-inset:\s*max\(0\.5rem,\s*env\(safe-area-inset-bottom/,
    );
    expect(globalsCssSource).toMatch(
      /\.captain-mobile-nav\s*\{[^}]*--captain-mobile-home-inset/,
    );
  });

  it("keeps tab titles out of the home-indicator spacer", () => {
    // Content-row min-height must live on the list, not the padded nav
    // (border-box min-height would crush labels into the inset).
    expect(globalsCssSource).toMatch(
      /\.captain-mobile-nav\s*\{[^}]*min-height:\s*0[^}]*--captain-mobile-home-inset/,
    );
    expect(globalsCssSource).not.toMatch(
      /\.captain-mobile-nav\s*\{[^}]*min-height:\s*var\(--captain-mobile-tab-clearance\)/,
    );
    expect(globalsCssSource).toMatch(
      /\.captain-mobile-nav__list\s*\{[^}]*min-height:\s*var\(--captain-mobile-tab-clearance\)/,
    );
    expect(globalsCssSource).toMatch(
      /--captain-mobile-nav-offset:\s*calc\(\s*var\(--captain-mobile-tab-clearance\)\s*\+\s*var\(--captain-mobile-home-inset\)/,
    );
  });

  it("floors the iPhone tab inset in Safari and the installed app", () => {
    // 42px = 34px home bar + 8px air on every iPhone portrait.
    expect(globalsCssSource).toContain("html[data-captain-ios-home-overlay]");
    expect(globalsCssSource).toMatch(
      /@supports \(-webkit-touch-callout: none\)\s*\{[\s\S]*?@media \(max-width: 767px\)\s*\{\s*:root\s*\{\s*--captain-mobile-home-inset:\s*max\(\s*2\.625rem,/,
    );
    expect(globalsCssSource).toMatch(
      /@media \(display-mode: standalone\) and \(max-width: 767px\)/,
    );
    expect(globalsCssSource).toContain(
      "--captain-mobile-home-inset: max(\n        2.625rem",
    );
    expect(mobileNavSource).toContain("justify-center");
    expect(mobileNavSource).not.toContain("justify-end");
    expect(appViewportSource).toContain("resolveCaptainShellHeightVar");
    expect(globalsCssSource).not.toContain(
      "@media (hover: none) and (pointer: coarse)",
    );
    expect(globalsCssSource).not.toMatch(
      /@media \(pointer: coarse\) \{\s*:root,/,
    );
    expect(appViewportSource).toContain("data-captain-standalone");
    expect(appViewportSource).toContain("isCaptainStandaloneDisplay()");
    expect(appViewportSource).toContain("data-captain-ios-home-overlay");
    expect(appViewportSource).toContain("shouldFloorIosTabHomeInset");
  });

  it("keeps the phone captain bar opaque so the iOS top fade stays off", () => {
    expect(rootLayoutSource).toContain('statusBarStyle: "default"');
    expect(rootLayoutSource).not.toContain("black-translucent");
    expect(globalsCssSource).toMatch(
      /@media \(max-width: 767px\) \{\s*\.captain-bar--calm \{\s*background-color: var\(--background\);\s*background-image: var\(--captain-shell-sky\);\s*background-repeat: no-repeat;\s*backdrop-filter: none;/,
    );
    expect(globalsCssSource).toMatch(
      /@media \(max-width: 767px\) \{\s*\.captain-bar--calm \{[^}]*\}\s*\.captain-bar--calm::before \{\s*background: none;\s*backdrop-filter: none;/,
    );
    expect(globalsCssSource).not.toMatch(
      /\.captain-bar--calm::before \{[^}]*backdrop-filter:\s*blur\(/,
    );
  });

  it("keeps the captain bar on the shell sky, with icons above it", () => {
    expect(globalsCssSource).toMatch(
      /\.captain-bar--calm \{[^}]*background-image: var\(--captain-shell-sky\)/,
    );
    expect(globalsCssSource).toMatch(
      /\.captain-bar--calm::before \{[^}]*z-index: 0;[^}]*background: none;[^}]*backdrop-filter: none;/,
    );
    expect(globalsCssSource).toMatch(/\.captain-bar__inner \{[^}]*z-index: 1;/);
    expect(globalsCssSource).not.toMatch(
      /\.captain-bar--calm[^{]*\{[^}]*backdrop-filter:\s*blur\(/,
    );
    expect(globalsCssSource).toContain("--captain-shell-sky:");
    expect(globalsCssSource).toContain("--captain-shell-sky-reach: 16rem");
    expect(globalsCssSource).toMatch(
      /\.captain-main::before \{[^}]*var\(--captain-shell-sky-reach\)/,
    );
    expect(globalsCssSource).not.toMatch(
      /\.captain-main::before \{[^}]*radial-gradient/,
    );
    expect(globalsCssSource).toContain("--captain-ios-header-feather: 1.5rem");
    expect(globalsCssSource).toContain(
      "env(safe-area-inset-top, 0px) + var(--captain-ios-header-feather)",
    );
  });

  it("keeps installed iPhone PWA viewport-edge chrome opaque (no stacked frost)", () => {
    expect(globalsCssSource).toMatch(
      /@media \(display-mode: standalone\) and \(max-width: 767px\)[\s\S]*?\.captain-bar--calm,\s*\.captain-bar--calm::before,\s*\.marketing-site-header,\s*\.captain-cookie-consent\s*\{[\s\S]*?backdrop-filter:\s*none/,
    );
    expect(globalsCssSource).toMatch(
      /@media \(display-mode: standalone\) and \(max-width: 767px\)[\s\S]*?\.ops-mobile-header\s*\{[\s\S]*?backdrop-filter:\s*none/,
    );
    expect(globalsCssSource).toMatch(
      /html\[data-captain-ios-home-overlay\] \.captain-bar--calm,\s*html\[data-captain-ios-home-overlay\] \.captain-bar--calm::before,\s*html\[data-captain-ios-home-overlay\] \.marketing-site-header,\s*html\[data-captain-ios-home-overlay\] \.captain-cookie-consent\s*\{[\s\S]*?backdrop-filter:\s*none/,
    );
    expect(captainsBarSource).toContain("captain-bar--calm");
    expect(cookieBarSource).toContain("captain-cookie-consent");
    expect(opsShellSource).toContain("ops-mobile-header");
  });

  it("keeps mobile tab selected state as gold tint — no selected circle", () => {
    expect(mobileNavSource).not.toContain("icon-wrap");
    expect(mobileNavSource).not.toContain("rounded-full");
    expect(mobileNavSource).not.toContain("size-9");
    expect(mobileNavSource).not.toContain("text-[0.6875rem]");
    expect(mobileNavSource).toContain("captain-mobile-nav__label");
    expect(mobileNavSource).not.toContain("backdrop-blur");
    expect(mobileNavSource).not.toContain("bg-background/75");
    expect(mobileNavSource).not.toContain("transition-colors");
    expect(mobileNavSource).toContain('active && "text-[var(--captain-gold)]"');
    expect(globalsCssSource).not.toContain("captain-mobile-nav__icon-wrap");
    expect(globalsCssSource).toContain(
      ".captain-mobile-nav__item--active:hover",
    );
    expect(globalsCssSource).toMatch(
      /\.captain-mobile-nav__item--active \.captain-mobile-nav__icon[\s\S]*?stroke:\s*var\(--captain-gold\)/,
    );
    expect(globalsCssSource).toMatch(
      /\.captain-mobile-nav__item \.captain-mobile-nav__icon\s*\{[^}]*transition:\s*none/,
    );
  });

  it("defines a single mobile nav offset token for fixed bottom chrome", () => {
    expect(globalsCssSource).toContain("--captain-mobile-tab-clearance");
    expect(globalsCssSource).toContain("--captain-mobile-nav-offset");
    expect(globalsCssSource).toMatch(
      /\.captain-fixed-above-mobile-nav\s*\{[^}]*--captain-mobile-nav-offset/,
    );
  });

  it("renders no floating Import button over page content", () => {
    // Import is a header button on Spend and Activity; a fixed bottom-right
    // control covered the right-hand money column on every table page.
    expect(captainShellSource).not.toContain("QuickImportFab");
    expect(captainShellSource).not.toContain("captain-main--import-fab");
    expect(globalsCssSource).not.toContain(".captain-import-fab");
    expect(globalsCssSource).not.toContain("--captain-fab-content-clearance");
  });

  it("applies phone main pad after the base captain-main rule", () => {
    // Source order: base (desktop safe-area bottom) then phone media (calm 1rem).
    // If phone block is earlier, base wins and double-pads with the tab bar.
    const baseIdx = globalsCssSource.indexOf(
      "/* ≥md / default: main owns bottom safe-area",
    );
    const phoneIdx = globalsCssSource.indexOf(
      "Phone main pad — MUST follow the base .captain-main rule",
    );
    expect(baseIdx).toBeGreaterThan(-1);
    expect(phoneIdx).toBeGreaterThan(baseIdx);
  });

  it("keeps Ask Westara in the phone header action rail", () => {
    expect(captainsBarSource).toContain("captain-bar-action-btn--ai");
    expect(captainsBarSource).not.toMatch(
      /captain-bar-action-btn--ai[^\n]*hidden sm:inline-flex/,
    );
    expect(captainsBarSource).toContain("max-sm:hidden");
  });

  it("keeps the centered phone mark, parks refresh below 640, and fits the action cluster after the base gap", () => {
    expect(captainsBarSource).not.toMatch(
      /captain-bar-refresh[^\n]*hidden sm:inline-flex/,
    );
    expect(captainsBarSource).toContain("captain-bar-overflow-refresh");
    const phoneChrome = globalsCssSource.lastIndexOf("depot-phone-chrome");
    expect(phoneChrome).toBeGreaterThan(-1);
    const phone = globalsCssSource.slice(phoneChrome);
    expect(phone).not.toMatch(
      /\.captain-bar__brand-mobile\s*\{[^}]*display:\s*none/,
    );
    expect(phone).toMatch(
      /@media \(max-width: 639px\)\s*\{\s*\.captain-bar-refresh\s*\{[^}]*display:\s*none/,
    );
    expect(phone).toMatch(
      /\.captain-bar-refresh \.captain-bar-action-btn\s*\{[^}]*min-height:\s*2\.75rem/,
    );
    expect(captainsBarSource).toContain("captain-bar-actions--phone");
    expect(captainsBarSource).toContain("captain-bar-needs-feed");
    expect(captainsBarSource).not.toContain("ring-amber-500/30");
    expect(globalsCssSource).toMatch(
      /@media \(min-width: 768px\)\s*\{\s*\.captain-bar-needs-feed\s*\{[^}]*display:\s*inline-flex/,
    );
    const gapIdx = globalsCssSource.indexOf(
      ".captain-bar-actions {\n    display: flex;",
    );
    const phoneIdx = globalsCssSource.indexOf("captain-bar-actions--phone");
    expect(gapIdx).toBeGreaterThan(-1);
    expect(phoneIdx).toBeGreaterThan(gapIdx);
    expect(globalsCssSource).not.toContain("margin-inline-start: -0.625rem");
    expect(globalsCssSource).toContain("--captain-mark-box: 2.5rem");
    const narrowHeader = globalsCssSource.slice(
      globalsCssSource.indexOf("@media (max-width: 415px)"),
      globalsCssSource.indexOf("Mobile hamburger"),
    );
    expect(narrowHeader).toContain(
      "padding-inline: max(0.75rem, env(safe-area-inset-left, 0px))",
    );
    expect(narrowHeader).not.toMatch(
      /padding-inline:\s*env\(safe-area-inset-left,\s*0px\)\s*env\(safe-area-inset-right,\s*0px\)/,
    );
  });

  it("puts the Übersicht command field in the bar and the loop on other routes", () => {
    expect(captainsBarSource).toContain("captain-bar-search");
    expect(captainsBarSource).toContain("barSearchHostRef");
    expect(captainShellSource).toContain("dockBarSearch");
    // Loop lives in the bar's icon cluster (md+), never in the sidebar header.
    expect(captainsBarSource).toContain("onSearchOpen && !barSearchHostRef");
    expect(captainsBarSource).toContain("captain-bar-search-loop");
    expect(globalsCssSource).toMatch(
      /@media \(max-width: 767px\)\s*\{\s*\.captain-bar-search-loop\s*\{\s*display:\s*none/,
    );
    expect(sidebarSource).not.toContain("onSearchOpen");
    expect(sidebarSource).not.toContain("openSearchAria");
    expect(captainsBarSource).toContain("captain-bar-mobile-search");
    expect(mobileNavDrawerSource).not.toContain("mobile-nav-drawer-search");
    expect(globalsCssSource).toContain("captain-bar-search__input");
    expect(globalsCssSource).toContain("captain-bar-search-panel");
    expect(globalsCssSource).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.captain-bar-search-panel\s*\{[^}]*animation:\s*none/,
    );
  });

  it("shows bar Vermögen only in household focus", () => {
    expect(captainsBarSource).toContain("resolveCaptainBarKpiMode");
    expect(captainsBarSource).toContain('barKpiMode === "netWorth"');
    expect(captainsBarSource).toContain("captain-bar-kpi-row--single");
    expect(captainShellSource).not.toContain("hidePortfolioKpis");
  });

  it("keeps sticky-bar KPI zeros as figures on a shared label/value baseline", () => {
    expect(captainsBarSource).toContain('zero="figure"');
    expect(captainsBarSource).toContain("captain-bar-kpi-badge__value-inner");
    expect(globalsCssSource).toMatch(
      /\.captain-bar-kpi-badge\s*\{[^}]*align-items:\s*baseline/,
    );
    expect(globalsCssSource).toMatch(
      /\.captain-bar-kpi-badge--truncate \.captain-bar-kpi-badge__value-inner\s*\{[^}]*overflow:\s*hidden/,
    );
    expect(globalsCssSource).toMatch(
      /\.captain-bar-kpi-badge--truncate \.captain-bar-kpi-badge__value-inner\s*\{[^}]*line-height:\s*calc\(1em \+ 4px\)/,
    );
    expect(globalsCssSource).not.toMatch(
      /\.captain-bar-kpi-badge--truncate \.captain-bar-kpi-badge__value\s*\{[^}]*overflow:\s*hidden/,
    );
    expect(globalsCssSource).toMatch(
      /\.captain-bar-treasury-donut\s*\{[^}]*transform:\s*translateY\(-1px\)/,
    );
  });

  it("places phone Search next to the hamburger in the bar, not in the drawer", () => {
    expect(captainsBarSource).toContain("captain-bar-mobile-lead");
    expect(captainsBarSource).toContain("captain-bar-mobile-search");
    expect(mobileNavDrawerSource).not.toContain("mobile-nav-drawer-search");
  });

  it("uses Back on phone overflow routes and hamburger on tab roots", () => {
    expect(captainsBarSource).toContain("isCaptainMobileStackBackRoute");
    expect(captainsBarSource).toContain("ChevronLeft");
    expect(captainsBarSource).toContain("captain-bar-mobile-back");
    expect(captainsBarSource).toContain("captain-bar-mobile-menu");
    expect(captainsBarSource).not.toContain("data-overflow-active");
    expect(globalsCssSource).not.toContain("data-overflow-active");
  });

  it("hands focus across the toggle for keyboard only, and after a resize collapse", () => {
    // Mouse toggles must not focus the crane (its tooltip opens on focus).
    expect(sidebarSource).toContain(
      'event.detail === 0 ? "keyboard" : "pointer"',
    );
    expect(sidebarSource).toMatch(/if \(source === "pointer"\) \{/);
    // A collapse the button did not start (viewport) still returns focus.
    expect(sidebarSource).toContain("headerHasFocusRef");
    expect(sidebarSource).toContain('addEventListener("focusout", onFocusOut)');
    expect(sidebarSource).toContain("!target.isConnected");
  });

  it("keeps the collapsed rail header on the shared row height", () => {
    // The crane is the expand control, so the row never stacks icons and its
    // hairline meets the bar's on every route.
    expect(sidebarSource).toContain("captain-shell-header-row");
    expect(sidebarSource).toContain(
      "onExpand={onToggle ? handleToggle : undefined}",
    );
    expect(sidebarSource).toContain("onToggle && !isCollapsed");
    const brandSource = readFileSync(
      path.join(process.cwd(), "components/captain/sidebar-brand.tsx"),
      "utf8",
    );
    expect(brandSource).toContain("captain-sidebar-expand");
    expect(brandSource).toContain("aria-label={expandLabel}");
    for (const selector of [
      ".captain-sidebar.captain-sidebar--collapsed .captain-sidebar-header",
      'html[data-captain-sidebar-collapsed="1"] .captain-sidebar-header',
    ]) {
      const start = globalsCssSource.indexOf(`${selector} {`);
      expect(start).toBeGreaterThan(-1);
      const block = globalsCssSource.slice(
        start,
        globalsCssSource.indexOf("}", start),
      );
      expect(block).not.toMatch(/flex-direction:\s*column/);
      expect(block).not.toMatch(/height:\s*auto/);
    }
    expect(globalsCssSource).toMatch(
      /html\[data-captain-sidebar-collapsed="1"\] \.captain-sidebar-tools\s*\{\s*display:\s*none/,
    );
    expect(globalsCssSource).toMatch(
      /\.captain-sidebar-expand:focus-visible \.captain-sidebar-expand__icon/,
    );
  });

  it("hides the header seam at rest and shows it once the page scrolls", () => {
    // 2026-12-21: one calm surface at the top of a page. The
    // transparent border keeps both rows on the same height.
    expect(globalsCssSource).toMatch(
      /\.captain-shell-header-row \{[^}]*border-bottom: 1px solid transparent;/,
    );
    expect(globalsCssSource).toMatch(
      /\.captain-bar--scrolled \.captain-shell-header-row \{\s*border-bottom-color: var\(--border-80\);/,
    );
    expect(captainsBarSource).toContain("useMainScrolledPast(0)");
    expect(captainsBarSource).toContain(
      'scrolledUnder && "captain-bar--scrolled"',
    );
  });

  it("keeps the desktop header at 52px and the phone row at 64px", () => {
    expect(globalsCssSource).toMatch(/--captain-shell-header-height:\s*4rem;/);
    expect(globalsCssSource).toMatch(
      /@media \(min-width: 768px\)\s*\{\s*:root\s*\{\s*--captain-shell-header-height:\s*3\.25rem;/,
    );
  });

  it("keeps phone bar rails and the centered mark", () => {
    expect(globalsCssSource).toMatch(
      /grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto\s+minmax\(0,\s*1fr\)/,
    );
    expect(globalsCssSource).toMatch(
      /\.captain-bar__brand-mobile\s*\{[^}]*grid-column:\s*2/,
    );
    expect(globalsCssSource).toMatch(
      /\.captain-bar__brand-mobile\s*\{[^}]*display:\s*inline-flex/,
    );
    const phoneChrome = globalsCssSource.lastIndexOf("depot-phone-chrome");
    expect(phoneChrome).toBeGreaterThan(-1);
    const phone = globalsCssSource.slice(phoneChrome);
    expect(phone).not.toMatch(
      /\.captain-bar__brand-mobile\s*\{[^}]*display:\s*none/,
    );
    expect(phone).toMatch(
      /@media \(max-width: 639px\)\s*\{\s*\.captain-bar-refresh\s*\{[^}]*display:\s*none/,
    );
    // Utilities must not re-skew rails
    expect(globalsCssSource).toMatch(
      /\.captain-bar-actions\s*\{[^}]*margin-left:\s*0\s*!important/,
    );
  });

  it("keeps the night rail on the page and billing groups on the card step", () => {
    expect(globalsCssSource).toContain("--captain-rail: var(--surface-subtle)");
    expect(globalsCssSource).toContain("--captain-rail: var(--sidebar)");
    expect(globalsCssSource).toMatch(
      /\.captain-sidebar\s*\{[^}]*background:\s*var\(--captain-rail\)/,
    );
    expect(sidebarSource).not.toContain("bg-[var(--surface-subtle)]");
    expect(globalsCssSource).toMatch(
      /\.billing-panel\s*\{[^}]*background:\s*var\(--captain-product-card-bg\)/,
    );
    expect(globalsCssSource).toContain(
      "--captain-product-card-bg: hsl(var(--ink-h) var(--ink-s) 14%)",
    );
    expect(globalsCssSource).toMatch(
      /\.plan-tier-card\s*\{[^}]*background:\s*var\(--captain-product-card-bg\)/,
    );
    expect(globalsCssSource).toContain(
      "--captain-skeleton: color-mix(in srgb, var(--foreground) 7%, transparent)",
    );
    expect(skeletonSource).toContain("bg-[var(--captain-skeleton)]");
    expect(skeletonSource).not.toContain("bg-muted");
  });

  it("paints the active sidebar link as a warm pill", () => {
    expect(globalsCssSource).toMatch(
      /\.captain-sidebar-nav-item\[aria-current="page"\] \{[^}]*--captain-gold\) 12%/,
    );
    expect(globalsCssSource).toMatch(
      /\.captain-sidebar-nav-item\[aria-current="page"\]::before \{[^}]*content:\s*none/,
    );
  });

  it("constrains the desktop sidebar so footer chrome cannot overflow the shell", () => {
    expect(sidebarSource).toContain("min-h-0");
    expect(sidebarSource).toContain("max-h-full");
    expect(sidebarSource).toContain("overflow-hidden");
    expect(sidebarSource).toContain("captain-sidebar-tools");
    expect(sidebarSource).not.toContain("captain-sidebar-collapse-footer");
    expect(sidebarSource).toMatch(/h-full max-h-full min-h-0/);
    expect(globalsCssSource).toMatch(
      /\.captain-sidebar\s*\{[^}]*max-height:\s*100%/,
    );
    expect(globalsCssSource).not.toContain("captain-sidebar-collapse-footer");
    expect(sidebarSource).not.toContain("captain-sidebar-encryption");
    expect(sidebarSource).not.toContain("connectionEncrypted");
    expect(globalsCssSource).not.toContain("captain-sidebar-encryption");
  });
});

describe("household nav group", () => {
  it("keeps Haushalt open — section titles are not fold controls", () => {
    expect(captainNavSource).not.toContain("collapsible:");
    expect(sidebarSource).not.toContain("SidebarCollapsibleGroup");
    expect(globalsCssSource).not.toContain("captain-sidebar-section-trigger");
  });
});

describe("visible captain main locator", () => {
  const authSiteChromeSource = readFileSync(
    path.join(process.cwd(), "components/auth/auth-site-chrome.tsx"),
    "utf8",
  );
  const authBrandShellSource = readFileSync(
    path.join(process.cwd(), "components/auth/auth-brand-shell.tsx"),
    "utf8",
  );
  const pagesHelperSource = readFileSync(
    path.join(process.cwd(), "e2e/helpers/pages.ts"),
    "utf8",
  );

  it("keeps a single captain main id and scopes e2e to that shell", () => {
    expect(captainShellSource.match(/id="main-content"/g)).toHaveLength(1);
    expect(captainShellSource).toContain("captain-app-shell");
    expect(captainShellSource).toContain("captain-main");

    for (const authSource of [authSiteChromeSource, authBrandShellSource]) {
      expect(authSource).toContain('id="main-content"');
      expect(authSource).not.toContain("captain-main");
      expect(authSource).not.toContain("captain-app-shell");
    }

    expect(pagesHelperSource).toContain('.captain-app-shell:visible").last()');
    expect(pagesHelperSource).toContain("main.captain-main");
    expect(pagesHelperSource).toContain("toHaveCount(1");
  });
});
