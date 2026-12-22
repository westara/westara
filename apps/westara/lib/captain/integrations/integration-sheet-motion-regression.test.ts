import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const CONNECT_SHEETS = [
  "components/captain/bank-ais/bank-ais-connect-sheet.tsx",
  "components/captain/bank-ais/bank-ais-return-sheet.tsx",
  "components/captain/etoro-connect/etoro-connect-sheet.tsx",
  "components/captain/btc-watch/btc-watch-connect-sheet.tsx",
  "components/captain/intelligence/ai-insights-sheet.tsx",
  "components/captain/intelligence/bank-statement-import-sheet.tsx",
  "components/captain/sidebar-user-menu.tsx",
  "components/captain/feedback/feedback-sheet.tsx",
  "components/captain/pwa-install-coach-sheet.tsx",
  "components/captain/import/quick-import-sheet.tsx",
  "components/captain/accounts/account-detail-sheet.tsx",
  "components/captain/accounts/account-form-sheet.tsx",
  "components/captain/fleet/fleet-position-sheet.tsx",
  "components/captain/logbook/logbook-instrument-feed-sheet.tsx",
  "components/captain/logbook/logbook-bulk-identifier-sheet.tsx",
  "components/captain/radar/watchlist-deep-scan-sheet.tsx",
  "components/captain/reports/year-end-aum-sheets.tsx",
  "components/captain/reports/closed-round-chart-sheet.tsx",
  "components/captain/budget/budget-outbox-conflict-sheet.tsx",
  "components/captain/budget/budget-rules-suggest-sheet.tsx",
  "components/captain/budget/budget-draft-from-actuals-sheet.tsx",
  "components/captain/budget/budget-rules-apply-sheet.tsx",
  "components/captain/budget/budget-reclassify-sheet.tsx",
  "components/captain/budget/budget-rule-form-sheet.tsx",
  "components/captain/settings/security-settings.tsx",
  "components/captain/intelligence/ai-recategorize-confirm-sheet.tsx",
  "components/captain/command-palette.tsx",
  "components/auth/auth-site-chrome.tsx",
] as const;

const LEGACY_GRABBER = "h-1 w-10 rounded-full bg-muted-foreground/25";

describe("integration connect sheet motion", () => {
  it("opts phone connect sheets into drag-dismiss and drops the duplicate grabber", () => {
    for (const rel of CONNECT_SHEETS) {
      const src = readFileSync(path.join(process.cwd(), rel), "utf8");
      expect(src, rel).toMatch(/dismiss="drag"/);
      expect(src, rel).not.toContain(LEGACY_GRABBER);
    }
  });

  it("holds the assign sheet while nested retry-connect is open", () => {
    const src = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bank-ais/bank-ais-return-sheet.tsx",
      ),
      "utf8",
    );
    expect(src).toMatch(/disablePointerDismissal=\{retryOpen\}/);
  });

  it("holds account/fleet delete confirms and logbook nested dialogs", () => {
    expect(
      readFileSync(
        path.join(
          process.cwd(),
          "components/captain/accounts/account-form-sheet.tsx",
        ),
        "utf8",
      ),
    ).toMatch(/disablePointerDismissal=\{deleteDialogOpen\}/);
    expect(
      readFileSync(
        path.join(
          process.cwd(),
          "components/captain/fleet/fleet-position-sheet.tsx",
        ),
        "utf8",
      ),
    ).toMatch(/disablePointerDismissal=\{deleteDialogOpen\}/);
    expect(
      readFileSync(
        path.join(
          process.cwd(),
          "components/captain/logbook/logbook-instrument-feed-sheet.tsx",
        ),
        "utf8",
      ),
    ).toMatch(/disablePointerDismissal=\{discardDialogOpen\}/);
    expect(
      readFileSync(
        path.join(
          process.cwd(),
          "components/captain/logbook/logbook-bulk-identifier-sheet.tsx",
        ),
        "utf8",
      ),
    ).toMatch(/disablePointerDismissal=\{largeBatchDialogOpen\}/);
  });

  it("holds feedback while discard confirm or screenshot menu is open", () => {
    const src = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/feedback/feedback-sheet.tsx",
      ),
      "utf8",
    );
    expect(src).toMatch(
      /disablePointerDismissal=\{discardOpen \|\| shotMenuOpen\}/,
    );
  });

  it("holds Ask while a recategorize confirm sheet is open", () => {
    const src = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/intelligence/ai-assistant-sheet.tsx",
      ),
      "utf8",
    );
    expect(src).toMatch(/disablePointerDismissal=\{recategorizeOpen\}/);
  });

  it("keeps Connect-your-bank below the status bar on phones", () => {
    const src = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bank-ais/bank-ais-connect-sheet.tsx",
      ),
      "utf8",
    );
    expect(src).toMatch(/useMobileFormSheetKeyboardLayout/);
    expect(src).not.toMatch(/useMobileBottomSheetKeyboardLayout/);
    expect(src).not.toMatch(/BANK_AIS_CONNECT_SHEET_FILL_RATIO/);
    expect(src).not.toMatch(/height:\s*`\$\{keyboardLayout\.maxHeightPx\}px`/);
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    expect(css).toMatch(
      /\[data-slot="sheet-content"\]\.bank-ais-connect-sheet\[data-side="bottom"\][\s\S]*--captain-phone-panel-top/,
    );
  });

  it("caps Ask Westara on phones so long replies cannot push close chrome off-screen", () => {
    const src = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/intelligence/ai-assistant-sheet.tsx",
      ),
      "utf8",
    );
    expect(src).toMatch(
      /data-\[side=bottom\]:h-\[calc\(100dvh-var\(--captain-phone-panel-top,3\.75rem\)\)\]/,
    );
    expect(src).toMatch(
      /data-\[side=bottom\]:max-h-\[calc\(100dvh-var\(--captain-phone-panel-top,3\.75rem\)\)\]/,
    );
    expect(src).toMatch(/useMobileFormSheetKeyboardLayout/);
    expect(src).toMatch(/ask-westara-recap[\s\S]*<>\s*\{showFirstUse/);
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    expect(css).toMatch(
      /\[data-slot="sheet-content"\]\.ai-assistant-sheet\[data-side="bottom"\][\s\S]*height:\s*calc\(100dvh - var\(--captain-phone-panel-top, 3\.75rem\)\)/,
    );
    expect(css).toMatch(/--captain-phone-panel-top:\s*max\(\s*3\.75rem/);
    expect(css).toMatch(
      /@media \(max-width: 767px\) \{[\s\S]*\[data-slot="sheet-content"\]\[data-side="bottom"\][\s\S]*max-height:\s*calc\(100dvh - var\(--captain-phone-panel-top\)\)/,
    );
  });

  it("keeps avatar crop on overlay so pan is not stolen", () => {
    const src = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/settings/profile-avatar-crop-sheet.tsx",
      ),
      "utf8",
    );
    expect(src).not.toMatch(/dismiss="drag"/);
  });

  it("uses SegmentedControl for the Grok hub overview/connect switch", () => {
    const src = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/intelligence/grok-connection-hub.tsx",
      ),
      "utf8",
    );
    expect(src).toMatch(/SegmentedControl/);
    expect(src).not.toMatch(/role="tablist"/);
  });

  it("lists eToro as a bank picker row with a mark, one safety whisper", () => {
    const src = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bank-ais/bank-ais-connect-sheet.tsx",
      ),
      "utf8",
    );
    const broker = readFileSync(
      path.join(process.cwd(), "hooks/use-bank-ais-broker-picker.ts"),
      "utf8",
    );
    const parts = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bank-ais/bank-ais-connect-picker-parts.tsx",
      ),
      "utf8",
    );
    expect(broker).toMatch(/withEtoroConnectPicker/);
    expect(broker).toMatch(/withIbkrConnectPicker/);
    expect(broker).toMatch(/etoroConnectPickerInstitution/);
    expect(broker).toMatch(/ibkrConnectPickerInstitution/);
    expect(src).toMatch(/BankAisConnectInstitutionList/);
    expect(parts).toMatch(
      /BankAisConnectInstitutionMark\s+name=\{inst\.name\}\s+logo=\{inst\.logo\}/,
    );
    expect(src).toMatch(/isEtoroConnectPickerId/);
    expect(src).not.toMatch(/onConnectEtoro/);
    const whispers = src.match(/connectSafetyWhisper/g) ?? [];
    expect(whispers).toHaveLength(1);
  });
});
