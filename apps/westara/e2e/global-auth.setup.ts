import { test as setup } from "@playwright/test";

import { loginAsCaptain } from "./helpers/auth";
import { seedBudgetFixtureIfNeeded } from "./helpers/seed-budget";
import { seedFleetFixtureIfNeeded } from "./helpers/seed-fleet";

const AUTH_FILE = "e2e/.auth/captain.json";

setup("authenticate captain", async ({ page }) => {
  await loginAsCaptain(page);
  await seedFleetFixtureIfNeeded(page.request);
  await seedBudgetFixtureIfNeeded(page.request);
  await page.context().storageState({ path: AUTH_FILE });
});
