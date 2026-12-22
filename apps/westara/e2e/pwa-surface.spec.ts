import { CAPTAIN_PWA_CHROME_COLOR } from "@/lib/captain/core/pwa-manifest-shared";

import { installCookieConsentInitScript } from "./helpers/cookie-consent";
import { expect, test } from "./test";

test.describe("PWA install surface", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("manifest is standalone without a portrait lock", async ({
    request,
  }) => {
    const response = await request.get("/manifest.webmanifest");
    expect(response.ok()).toBeTruthy();
    const manifest = (await response.json()) as {
      display?: string;
      orientation?: string;
      theme_color?: string;
      background_color?: string;
      shortcuts?: { url: string }[];
      display_override?: string[];
      handle_links?: string;
      screenshots?: unknown[];
    };
    expect(manifest.display).toBe("standalone");
    expect(manifest.orientation).toBeUndefined();
    expect(manifest.theme_color).toBe(CAPTAIN_PWA_CHROME_COLOR);
    expect(manifest.background_color).toBe(CAPTAIN_PWA_CHROME_COLOR);
    expect(manifest.display_override).toEqual(
      expect.arrayContaining(["standalone"]),
    );
    expect(manifest.handle_links).toBe("preferred");
    expect(
      manifest.shortcuts?.some((item) => item.url.includes("source=pwa")),
    ).toBe(true);
    expect((manifest.screenshots ?? []).length).toBeGreaterThanOrEqual(2);
  });

  test("offline page hides Overview CTA when the browser is offline", async ({
    page,
  }) => {
    await installCookieConsentInitScript(page);
    await page.goto("/offline");
    await expect(
      page.getByRole("heading", {
        name: /Overview offline|Übersicht offline/i,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Open Overview|Übersicht öffnen/i }),
    ).toBeVisible();

    await page.context().setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await expect(
      page.getByRole("link", { name: /Open Overview|Übersicht öffnen/i }),
    ).toHaveCount(0);
  });
});
