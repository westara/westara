import { createHash, randomBytes } from "node:crypto";
import type { Browser, Page } from "@playwright/test";
import { eq, like } from "drizzle-orm";

import { withOwnerDb } from "@/lib/db";
import { users, verificationTokens } from "@/lib/db/auth-schema";

import {
  E2E_DEPLOYMENT_PASSWORD,
  provisionE2eCaptainAccount,
} from "./helpers/deployment";
import { emailLinkForE2e } from "./helpers/email-link";
import { expect, test } from "./test";

/**
 * A new sign-in email, the way a person changes it. Not @critical: who may
 * confirm what lives in Vitest (`email-change.db`, `confirm-ends-access.db`).
 */
const PASSWORD = E2E_DEPLOYMENT_PASSWORD;
const RUN = `email-change-${Date.now()}`;

test.use({ storageState: { cookies: [], origins: [] } });

const addresses = (name: string) => ({
  oldEmail: `${RUN}-${name}-old@example.com`,
  newEmail: `${RUN}-${name}-new@example.com`,
});

async function store(identifier: string, hashed: string) {
  await withOwnerDb((db) =>
    db.insert(verificationTokens).values({
      identifier,
      token: hashed,
      expires: new Date(Date.now() + 60 * 60 * 1000),
    }),
  );
}

const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");

/** The link from the letter. E2E sends no mail, see `emailLinkForE2e`. */
async function changeLink(oldEmail: string, newEmail: string) {
  const [user] = await withOwnerDb((db) =>
    db.select({ id: users.id }).from(users).where(eq(users.email, oldEmail)),
  );
  const token = randomBytes(32).toString("hex");
  await store(
    `email-change:${user?.id}:${newEmail}`,
    sha256(`email-change:${token}`),
  );
  return `/confirm-email?token=${token}`;
}

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  const password = page.locator("#signin-password");
  const usePassword = page.getByTestId("login-use-password");
  await expect(password.or(usePassword)).toHaveCount(1);
  if (await usePassword.isVisible()) await usePassword.click();
  await page.locator("#signin-email").fill(email);
  await password.fill(PASSWORD);
  await password.press("Enter");
  await expect(page).toHaveURL(/\/bridge/, { timeout: 30_000 });
}

/** Another device: nobody is signed in there. */
async function elsewhere(browser: Browser, run: (page: Page) => Promise<void>) {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  await run(await context.newPage());
  await context.close();
}

const setUser = (email: string, set: Partial<typeof users.$inferInsert>) =>
  withOwnerDb((db) => db.update(users).set(set).where(eq(users.email, email)));

test.describe("changing the sign-in email", () => {
  test.afterAll(async () => {
    await withOwnerDb((db) =>
      db.delete(users).where(like(users.email, `${RUN}%`)),
    );
  });

  test("ask, change your mind, ask again, confirm on this device", async ({
    page,
  }) => {
    const { oldEmail, newEmail } = addresses("here");
    await provisionE2eCaptainAccount(oldEmail, PASSWORD);
    await signIn(page, oldEmail);

    const waiting = page.getByTestId("pending-email-change");
    const ask = async () => {
      await page.goto("/settings/security");
      await page
        .locator("main")
        .getByRole("button", { name: "Change: Email", exact: true })
        .first()
        .click();
      await page.locator("#profile-new-email").fill(newEmail);
      await page.locator("#profile-email-password").fill(PASSWORD);
      await page.getByRole("button", { name: "Send link" }).click();
      await expect(waiting.filter({ visible: true })).toBeVisible();
      await expect(page.locator("#profile-new-email")).toHaveCount(0);
    };
    await ask();
    await waiting.getByRole("button", { name: "Cancel change" }).click();
    await expect(waiting).toHaveCount(0);

    await ask();
    await page.goto(await changeLink(oldEmail, newEmail));
    await expect(page.getByText(newEmail)).toBeVisible();
    await page.getByRole("button", { name: "Use this address" }).click();
    await page.getByRole("link", { name: "Go to Security" }).click();

    // Still signed in, and nothing waits any more.
    await expect(page).toHaveURL(/\/settings\/security/);
    await expect(
      page.getByTitle(newEmail).filter({ visible: true }),
    ).toBeVisible();
    await expect(waiting).toHaveCount(0);
  });

  test("a wrong password does nothing, the right one signs in", async ({
    browser,
  }) => {
    const { oldEmail, newEmail } = addresses("away");
    await provisionE2eCaptainAccount(oldEmail, PASSWORD);
    const link = await changeLink(oldEmail, newEmail);
    await elsewhere(browser, async (page) => {
      await page.goto(link);
      const password = page.locator("#confirm-password");
      await password.fill("not-my-password");
      await password.press("Enter");
      await expect(page.getByText(/That password is not right/)).toBeVisible();
      // A stranger learns nothing about the account.
      await expect(page.locator("body")).not.toContainText(oldEmail);
      await password.fill(PASSWORD);
      await password.press("Enter");
      await expect(page).toHaveURL(/\/settings\/security/, {
        timeout: 30_000,
      });
      await expect(
        page.getByTitle(newEmail).filter({ visible: true }),
      ).toBeVisible();
    });
  });

  test("without a password, sign in first and come back", async ({
    browser,
  }) => {
    const { oldEmail, newEmail } = addresses("code");
    await provisionE2eCaptainAccount(oldEmail, PASSWORD);
    await setUser(oldEmail, { passwordHash: null });
    const link = await changeLink(oldEmail, newEmail);
    await elsewhere(browser, async (page) => {
      await page.goto(link);
      await expect(page.locator("#confirm-password")).toHaveCount(0);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page).toHaveURL(/\/login\?callbackUrl=/);
      const back = new URL(page.url()).searchParams.get("callbackUrl") ?? "";
      expect(back).toBe(link);
      const origin = new URL(page.url()).origin;
      await page.goto(await emailLinkForE2e(origin, oldEmail, back));
      await page.getByRole("link", { name: "Open my account" }).click();
      await page.getByRole("button", { name: "Use this address" }).click();
      await expect(
        page.getByRole("link", { name: "Go to Security" }),
      ).toBeVisible();
    });
  });
});

test.describe("confirming an address for the first time", () => {
  /** Somebody signed up with a password. The address is still unconfirmed. */
  async function unconfirmed(name: string) {
    const email = `${RUN}-${name}@example.com`;
    await provisionE2eCaptainAccount(email, PASSWORD);
    await setUser(email, { emailVerified: null });
    const token = randomBytes(32).toString("hex");
    await store(email, sha256(token));
    return `/verify-email?${new URLSearchParams({ email, token })}`;
  }

  test.afterAll(async () => {
    await withOwnerDb((db) =>
      db.delete(users).where(like(users.email, `${RUN}%`)),
    );
  });

  test("with the password it is one step into the app", async ({ page }) => {
    await page.goto(await unconfirmed("known"));
    const password = page.locator("#confirm-password");
    await password.fill("not-my-password");
    await password.press("Enter");
    await expect(page.getByText(/That password is not right/)).toBeVisible();
    await password.fill(PASSWORD);
    await password.press("Enter");
    await expect(page).toHaveURL(/\/bridge/, { timeout: 30_000 });
  });

  test("without it, the next step is a code by email", async ({ page }) => {
    await page.goto(await unconfirmed("unknown"));
    await page
      .getByRole("button", { name: "I don’t know the password" })
      .click();
    await page.getByRole("link", { name: "Continue to sign in" }).click();
    // Which form opens first also depends on whether this server sends email.
    await expect(page).toHaveURL(/\/login\?.*magic=1/);
  });
});
