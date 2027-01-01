import { test as base, expect } from "@playwright/test";

import { cleanupE2eTestData, resetE2eTracker } from "./helpers/cleanup";
import { installPwaPromptDismissInitScript } from "./helpers/pwa-prompt";

export { expect };

export const test = base;

test.beforeEach(async ({ page }) => {
  resetE2eTracker();
  // Auto PWA install card is a dialog on /bridge — blocks hamburger + sheets.
  await installPwaPromptDismissInitScript(page);
});

test.afterEach(async ({ page }) => {
  await cleanupE2eTestData(page.request);
});
