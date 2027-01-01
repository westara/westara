import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { ACCOUNT_HELP_ITEM_IDS } from "@/lib/captain/about/westara-about-shared";

const sidebar = readFileSync(
  fileURLToPath(
    new URL(
      "../../../components/captain/sidebar-user-menu.tsx",
      import.meta.url,
    ),
  ),
  "utf8",
);
const helpMenu = readFileSync(
  fileURLToPath(
    new URL(
      "../../../components/captain/about/account-help-menu.tsx",
      import.meta.url,
    ),
  ),
  "utf8",
);
const brand = readFileSync(
  fileURLToPath(
    new URL("../../../components/captain/sidebar-brand.tsx", import.meta.url),
  ),
  "utf8",
);
const aboutSurface = readFileSync(
  fileURLToPath(
    new URL(
      "../../../components/captain/about/westara-about-surface.tsx",
      import.meta.url,
    ),
  ),
  "utf8",
);
const changelogSheet = readFileSync(
  fileURLToPath(
    new URL(
      "../../../components/captain/about/westara-changelog-sheet.tsx",
      import.meta.url,
    ),
  ),
  "utf8",
);
const legalNav = readFileSync(
  fileURLToPath(
    new URL(
      "../../../components/captain/captain-legal-nav.tsx",
      import.meta.url,
    ),
  ),
  "utf8",
);
const drawer = readFileSync(
  fileURLToPath(
    new URL(
      "../../../components/captain/captain-mobile-nav-drawer.tsx",
      import.meta.url,
    ),
  ),
  "utf8",
);
const footer = readFileSync(
  fileURLToPath(
    new URL("../../../components/captain/sidebar-footer.tsx", import.meta.url),
  ),
  "utf8",
);

function between(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  expect(from).toBeGreaterThan(-1);
  expect(to).toBeGreaterThan(from);
  return source.slice(from, to);
}

describe("account Hilfe & Support menu", () => {
  it("keeps phone sheet labels beside their icons and Lab clear of the dismiss", () => {
    const sheetItem = helpMenu.slice(
      helpMenu.indexOf("const SHEET_ITEM"),
      helpMenu.indexOf("const SHEET_SECTION_LABEL"),
    );
    expect(sheetItem).toContain("justify-start");
    expect(sheetItem).toContain("text-left");
    const sheetRows = helpMenu.slice(
      helpMenu.indexOf('variant === "sheet"'),
      helpMenu.indexOf("<DropdownMenuSub"),
    );
    expect(sheetRows).not.toContain("flex-1");
    const menuSheetItem = sidebar.slice(
      sidebar.indexOf("const SHEET_ITEM"),
      sidebar.indexOf("const SHEET_SECTION_LABEL"),
    );
    expect(menuSheetItem).toContain("justify-start");
    expect(menuSheetItem).toContain("text-left");
    const sheet = between(sidebar, "if (useSheet)", "const menuContent");
    expect(sheet).toContain("pr-[4.75rem]");
    expect(sheet).toContain("pt-7");
    const identity = between(
      sidebar,
      "const renderIdentityHeader",
      "if (useSheet)",
    );
    expect(identity).toContain("text-xs");
    expect(identity).not.toContain("text-[10px]");
  });

  it("puts the three help rows above Abmelden on the phone sheet", () => {
    const sheet = between(sidebar, "if (useSheet)", "const menuContent");
    const help = sheet.indexOf("<AccountHelpMenu");
    const signOut = sheet.indexOf(
      'data-testid="captain-account-menu-sign-out"',
    );
    expect(help).toBeGreaterThan(-1);
    expect(signOut).toBeGreaterThan(help);
    expect(sheet).toContain('variant="sheet"');
    expect(sheet).not.toContain("DropdownMenuSub");
  });

  it("keeps all phone account destinations in the scrollable sheet", () => {
    const sheet = between(sidebar, "if (useSheet)", "const menuContent");
    expect(sheet).toContain("min-h-0 flex-1");
    expect(sheet).toContain("overflow-y-auto");
    expect(sidebar).toContain("remainingItems = accountMenu.primary.filter");
    expect(sheet).toContain("leadingItems.map");
    expect(sheet).toContain("remainingItems.map");
    expect(sheet).toContain("accountMenu.recommend");
    expect(sheet).toContain("accountMenu.connections");
    expect(sheet).toContain('variant="sheet"');
    expect(sheet).toContain("href={item.href}");
    expect(sheet).toContain("<AccountHelpMenu");
    expect(sheet).toContain("<CaptainLegalNav");
    expect(sheet).toContain('data-testid="captain-account-menu-sign-out"');
  });

  it("keeps every account route on the desktop rail panel and opens it to the right", () => {
    const menu = sidebar.slice(sidebar.indexOf("const menuContent"));
    expect(menu).toContain("<AccountHelpMenu");
    expect(menu).toContain('variant="dropdown"');
    expect(menu).toContain('data-testid="captain-account-menu-legal"');
    expect(menu).toContain("openCaptainPwaInstall");
    expect(menu).toContain("leadingItems.map");
    expect(menu).toContain("remainingItems.map");
    expect(menu).toContain("accountMenu.recommend");
    expect(menu).toContain("<AccountConnectionsMenu");
    expect(menu).toContain('variant="dropdown"');
    expect(menu).toContain("item.href");
    expect(menu).toContain("<ThemeToggle");
    expect(menu).toContain("<CaptainFocusToggle");
    const signOut = menu.indexOf('data-testid="captain-account-menu-sign-out"');
    const profile = menu.indexOf("remainingItems.map");
    const connections = menu.indexOf("<AccountConnectionsMenu");
    const help = menu.indexOf("<AccountHelpMenu");
    expect(profile).toBeGreaterThan(-1);
    expect(connections).toBeGreaterThan(profile);
    expect(help).toBeGreaterThan(connections);
    expect(signOut).toBeGreaterThan(help);
    expect(menu).toContain('side="right"');
    expect(menu).toContain('align="end"');
    expect(menu).toContain("w-72");
    expect(menu).not.toContain('side={isCollapsed ? "right" : "top"}');
    expect(menu).not.toContain("w-(--anchor-width)");
    // Expanded rail trigger already renders name/email beside the panel; only
    // the collapsed avatar-only trigger repeats the identity header inside.
    expect(menu).toContain("isCollapsed || roleWhisper ? (");
    expect(menu).toContain("{isCollapsed ? (");
    expect(sidebar).toContain('surface === "bar" ? isMobile : !isMobile');
    expect(helpMenu).toContain("DropdownMenuSub");
    expect(helpMenu).toContain('side="right"');
    expect(helpMenu).toContain("WESTARA_HELP_LEARN_HREF");
    expect(helpMenu).toContain('href="/settings/kontakt"');
    expect(helpMenu).not.toContain("WESTARA_HELP_CENTER_HREF");
    expect(helpMenu).toContain("WESTARA_ISSUES_URL");
    expect(sidebar).toContain("feedback.openFeedback()");
  });

  it("keeps Über Westara on the account menu, not a header Beta pill", () => {
    expect(brand).not.toContain("captain-header-beta");
    expect(brand).not.toContain("westaraReleasePillLabel");
    expect(brand).not.toContain("openCaptainAbout");
    expect(sidebar).toContain("CAPTAIN_OPEN_ABOUT_EVENT");
  });

  it("lists Neu, Hilfe & Lernen, Feedback, and Über Westara", () => {
    expect(ACCOUNT_HELP_ITEM_IDS[0]).toBe("whatsNew");
    for (const id of ACCOUNT_HELP_ITEM_IDS) {
      expect(helpMenu).toContain(`t("${id}")`);
    }
    expect(helpMenu).toContain("Newspaper");
    const sheetRows = helpMenu.slice(
      helpMenu.indexOf('variant === "sheet"'),
      helpMenu.indexOf("<DropdownMenuSub"),
    );
    const flyout = helpMenu.slice(helpMenu.indexOf("<DropdownMenuSub"));
    expect(sheetRows.indexOf('t("whatsNew")')).toBeLessThan(
      sheetRows.indexOf('t("sendFeedback")'),
    );
    // The sidebar beside the flyout already shows both.
    expect(flyout).toContain('t("whatsNew")');
    expect(flyout).toContain('t("support")');
    expect(flyout).not.toContain('t("sendFeedback")');
    expect(flyout).not.toContain("WESTARA_HELP_LEARN_HREF");
    expect(aboutSurface).toContain("westara-about-copy");
    expect(aboutSurface).toContain("westara-about-version");
    expect(aboutSurface).toContain("westara-about-build");
    expect(aboutSurface).toContain("WESTARA_PRODUCT_VERSION");
    expect(aboutSurface).toContain("WESTARA_ABOUT_LEGAL_LINKS");
    expect(aboutSurface).toContain("westara-about-source-code");
    expect(aboutSurface).toContain("WESTARA_SOURCE_CODE_URL");
    expect(aboutSurface).toContain("licenseAgpl");
    expect(aboutSurface).toContain("licenseInter");
    expect(aboutSurface).toContain("licenseGeist");
    expect(aboutSurface).toContain("licenseMore");
  });

  it("opens the public changelog from the sheet and does not open it by itself", () => {
    expect(changelogSheet).toContain('target="_blank"');
    expect(changelogSheet).toContain('rel="noopener"');
    expect(changelogSheet).toContain("https://www.westara.io/changelog");
    expect(helpMenu).toContain("captain-account-menu-report-issue");
    expect(sidebar).toContain(
      "const [changelogOpen, setChangelogOpen] = useState(false)",
    );
    expect(sidebar).toContain("WestaraChangelogSheet");
    const effects = sidebar.match(
      /useEffect\(\(\) => \{[\s\S]*?\}, \[[^\]]*\]\);/g,
    );
    expect(effects?.length).toBeGreaterThan(0);
    for (const effect of effects ?? []) {
      expect(effect).not.toContain("setChangelogOpen(true)");
    }
    expect(changelogSheet).not.toContain("setChangelogOpen");
    expect(changelogSheet).not.toMatch(/setOpen\(true\)/);
  });
});

describe("account-menu legal links", () => {
  it("puts Datenschutz + Impressum in one row above Sign out on both account surfaces, not in the sidebar footer", () => {
    const sheet = between(sidebar, "if (useSheet)", "const menuContent");
    const menu = sidebar.slice(sidebar.indexOf("const menuContent"));
    // Phone sheet: the shared legal row, right before Sign out.
    const sheetLegal = sheet.indexOf("<CaptainLegalNav");
    const sheetSignOut = sheet.indexOf("captain-account-menu-sign-out");
    expect(sheetLegal).toBeGreaterThan(sheet.indexOf("<AccountHelpMenu"));
    expect(sheetSignOut).toBeGreaterThan(sheetLegal);
    // Desktop menu: the same two links as menu items, so arrow keys reach them.
    const menuLegal = menu.indexOf('data-testid="captain-account-menu-legal"');
    const menuSignOut = menu.indexOf("captain-account-menu-sign-out");
    expect(menuLegal).toBeGreaterThan(menu.indexOf("<AccountHelpMenu"));
    expect(menuSignOut).toBeGreaterThan(menuLegal);
    const menuLegalRow = menu.slice(menuLegal, menuSignOut);
    expect(menuLegalRow).toContain("<DropdownMenuItem");
    expect(menuLegalRow).toContain("legalHrefs.privacyHref");
    expect(menuLegalRow).toContain("legalHrefs.imprintHref");
    expect(menuLegalRow).toContain('target="_blank"');
    expect(menuLegalRow).toContain('tLegal("opensInNewTab")');

    expect(aboutSurface).toContain("WESTARA_ABOUT_LEGAL_LINKS");
    expect(aboutSurface).toMatch(
      /data-testid=\{`westara-about-\$\{link\.id\}`\}/,
    );
    expect(aboutSurface).toContain('if (id === "imprint")');
    expect(aboutSurface).toContain('if (id === "privacy")');

    expect(drawer).toContain("<CaptainLegalNav");
    expect(footer).not.toContain("CaptainLegalNav");

    const help = menu.indexOf("<AccountHelpMenu");
    const separatorBefore = menu.lastIndexOf("<DropdownMenuSeparator", help);
    const separatorAfter = menu.indexOf("<DropdownMenuSeparator", help);
    expect(help).toBeGreaterThan(-1);
    expect(separatorBefore).toBeGreaterThan(-1);
    expect(separatorAfter).toBeGreaterThan(help);
    expect(menu).not.toMatch(
      /<DropdownMenuSeparator[^>]*>\s*<DropdownMenuSeparator/,
    );

    expect(legalNav).not.toContain("DropdownMenuItem");
    expect(legalNav).not.toContain('variant === "dropdown"');
    expect(legalNav).not.toContain('variant?: "nav" | "dropdown"');
    expect(legalNav).toContain('target="_blank"');
    expect(legalNav).toContain("captain-legal-privacy");
    expect(legalNav).toContain("captain-legal-imprint");
  });
});

describe("account avatar triggers", () => {
  it("are round like the photo they hold, on the phone bar and the collapsed rail", () => {
    const sheetTrigger = between(sidebar, "if (useSheet)", "<Sheet ");
    const railTrigger = between(sidebar, "if (isCollapsed)", "{menuContent}");
    for (const trigger of [sheetTrigger, railTrigger]) {
      expect(trigger).toMatch(
        /captain-button-outline[^"]*overflow-hidden rounded-full p-0/,
      );
      expect(trigger).not.toContain("rounded-[calc(var(--radius)");
    }
  });
});
