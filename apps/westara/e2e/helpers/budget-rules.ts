import { expect, type Page } from "@playwright/test";

/** Page H1 — analytics “Rules at work” only mounts once a rule exists. */
export async function waitForBudgetRulesReady(page: Page) {
  await expect(
    page.getByRole("heading", { name: /^(Rules|Zuordnung)$/i }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page
      .getByTestId("budget-rules-add")
      .or(page.getByTestId("budget-rules-empty-add"))
      .first(),
  ).toBeVisible({ timeout: 15_000 });
}

/** Search lives on the Rules list toolbar. */
export async function fillBudgetRulesSearch(page: Page, query: string) {
  const search = page.locator("#budget-rules-search");
  await expect(search).toBeVisible({ timeout: 10_000 });
  await search.fill(query);
}
