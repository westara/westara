import type { Page } from "@playwright/test";

import { ensureBrokerageAccountRequest } from "./seed-fleet";

/** Ensures at least one fleet account exists for import transaction mapping. */
export async function ensureFleetAccount(page: Page, name = "Brokerage") {
  if (name !== "Brokerage") {
    throw new Error(
      `ensureFleetAccount only supports the shared E2E brokerage account (got "${name}")`,
    );
  }
  await ensureBrokerageAccountRequest(page.request);
}
