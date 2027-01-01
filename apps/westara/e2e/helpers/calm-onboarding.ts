import type { APIRequestContext, Page } from "@playwright/test";
import { eq } from "drizzle-orm";

import { withOwnerDb } from "@/lib/db";
import { platformRuntimeSettings } from "@/lib/db/platform-schema";

import { expect, test } from "../test";
import { fetchDeploymentRuntime } from "./deployment";
import { signUpByEmailLinkForE2e } from "./email-link";

const ROW_ID = "default";

type StoredFlags = Record<string, unknown>;

/** The flags as Ops stored them, to put back afterwards. Null: no row yet. */
async function readOpsFlags(): Promise<StoredFlags | null> {
  return withOwnerDb(async (db) => {
    const [row] = await db
      .select({ flags: platformRuntimeSettings.flags })
      .from(platformRuntimeSettings)
      .where(eq(platformRuntimeSettings.id, ROW_ID))
      .limit(1);
    return row ? (row.flags as StoredFlags) : null;
  });
}

/** Store flags the way `/ops/auth` does and wait until the server uses them. */
async function storeOpsFlags(
  request: APIRequestContext,
  flags: StoredFlags,
): Promise<void> {
  await withOwnerDb((db) =>
    db
      .insert(platformRuntimeSettings)
      .values({ id: ROW_ID, flags })
      .onConflictDoUpdate({
        target: platformRuntimeSettings.id,
        set: { flags, updatedAt: new Date() },
      }),
  );
  await expect
    .poll(
      async () => {
        const runtime = (await fetchDeploymentRuntime(request)) as {
          mode: string;
          calmOnboardingEnabled?: boolean;
        };
        const expected = flags.calmOnboardingEnabled ?? runtime.mode === "saas";
        return runtime.calmOnboardingEnabled === expected;
      },
      { timeout: 20_000 },
    )
    .toBe(true);
}

/**
 * Hold the Ops switch for one spec file and put the stored flags back at the
 * end. `null` is the app as shipped: nothing stored, so the default counts.
 */
export function holdCalmSwitchForE2e(enabled: boolean | null): void {
  let before: StoredFlags | null = null;
  test.beforeAll(async ({ playwright, baseURL }) => {
    const request = await playwright.request.newContext({ baseURL });
    before = await readOpsFlags();
    await storeOpsFlags(request, { ...before, calmOnboardingEnabled: enabled });
    await request.dispose();
  });
  test.afterAll(async ({ playwright, baseURL }) => {
    const request = await playwright.request.newContext({ baseURL });
    await storeOpsFlags(request, before ?? {});
    await request.dispose();
  });
}

/** Leave every question unanswered, however many this person gets. */
export async function skipCalmQuestionsForE2e(page: Page): Promise<void> {
  const bar = page.getByRole("progressbar").filter({ visible: true });
  const skip = page.locator(".calm__actions button[type=button]:visible");
  const total = Number(await bar.getAttribute("aria-valuemax"));
  for (let step = 1; step < total; step += 1) {
    // The first click may come before the page listens.
    await expect(async () => {
      await skip.click();
      await expect(bar).toHaveAttribute("aria-valuenow", String(step + 1), {
        timeout: 1_000,
      });
    }).toPass({ timeout: 30_000 });
  }
  await skip.click();
}

/** Sign up and follow the link, up to the first question. */
export async function calmSignUpForE2e(
  page: Page,
  email: string,
): Promise<void> {
  await signUpByEmailLinkForE2e(page, email);
  await page.waitForURL(/\/onboarding/, { timeout: 45_000 });
}
