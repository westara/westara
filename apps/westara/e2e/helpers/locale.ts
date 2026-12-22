import type { BrowserContext } from "@playwright/test";

/** Shared preference cookie with marketing/product (localhost E2E). */
export async function setCaptainLocaleCookie(
  context: BrowserContext,
  locale: string,
) {
  await context.addCookies([
    {
      name: "captain-locale-preference",
      value: locale,
      domain: "localhost",
      path: "/",
    },
  ]);
}

export async function setGermanLocale(context: BrowserContext) {
  await setCaptainLocaleCookie(context, "de");
}
