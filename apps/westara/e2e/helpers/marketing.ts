import { expect, type Locator, type Page } from "@playwright/test";

/** Sign-up CTA may render as Link or Button+Link depending on surface. */
export function marketingSignUpCta(page: Page, label: string): Locator {
  return page
    .getByRole("link", { name: label })
    .or(page.getByRole("button", { name: label }));
}

export async function expectMarketingSignUpCtaVisible(
  page: Page,
  label: string,
): Promise<void> {
  await expect(marketingSignUpCta(page, label).first()).toBeVisible();
}
