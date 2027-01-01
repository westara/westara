import type { CDPSession, Page } from "@playwright/test";
import { eq, sql } from "drizzle-orm";
import { decode, encode } from "next-auth/jwt";

import { withOwnerDb } from "@/lib/db";
import { profiles, users } from "@/lib/db/auth-schema";
import { platformRuntimeSettings } from "@/lib/db/platform-schema";
import { PLATFORM_RUNTIME_SETTINGS_ID } from "@/lib/ops/platform-runtime-settings-shared";

import {
  E2E_DEPLOYMENT_PASSWORD,
  provisionE2eCaptainAccount,
} from "./helpers/deployment";
import { emailLinkForE2e } from "./helpers/email-link";
import { expect, test } from "./test";

/**
 * Passkeys in a real browser with Chrome's virtual authenticator.
 * Not @critical: wrong origins, reuse, limits and two-factor live in Vitest
 * (`passkeys.db`, `passkey-sign-in-flow.db`). A new person for every test: the
 * shared captain keeps no passkey, and the app remembers a name for a minute,
 * so one person changed in the database would still show the name from before.
 */
let email = "";
const PASSWORD = E2E_DEPLOYMENT_PASSWORD;

test.use({ storageState: { cookies: [], origins: [] } });

/** A device that can hold passkeys and always says yes to its owner. */
async function addDevice(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send(
    "WebAuthn.addVirtualAuthenticator",
    {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    },
  );
  return { cdp, authenticatorId };
}

const setPresence = (
  { cdp, authenticatorId }: { cdp: CDPSession; authenticatorId: string },
  enabled: boolean,
) =>
  cdp.send("WebAuthn.setAutomaticPresenceSimulation", {
    authenticatorId,
    enabled,
  });

async function signInWithPassword(page: Page) {
  await page.goto("/login");
  // Either form may be first. One of each, once the page has streamed in.
  const password = page.locator("#signin-password");
  const usePassword = page.getByTestId("login-use-password");
  await expect(password.or(usePassword)).toHaveCount(1);
  if (await usePassword.isVisible()) await usePassword.click();
  await page.locator("#signin-email").fill(email);
  await password.fill(PASSWORD);
  await password.press("Enter");
  await expect(page).toHaveURL(/\/bridge/, { timeout: 30_000 });
}

const signInProvider = async (page: Page) =>
  (
    (await (await page.request.get("/api/auth/session")).json()) as {
      signInProvider?: string;
    }
  ).signInProvider;

const SESSION_COOKIE = /^(__Secure-)?next-auth\.session-token$/;
const sessionSecret = () =>
  process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET ?? "";

async function readSession(page: Page) {
  const cookie = (await page.context().cookies()).find(({ name }) =>
    SESSION_COOKIE.test(name),
  );
  const token = await decode({ token: cookie?.value, secret: sessionSecret() });
  if (!cookie || !token) throw new Error("Nobody is signed in here.");
  return { cookie, token };
}

/** The same session, begun an hour ago. */
async function ageSignIn(page: Page) {
  const { cookie, token } = await readSession(page);
  const value = await encode({
    token: { ...token, signInAt: Date.now() - 60 * 60 * 1000 },
    secret: sessionSecret(),
  });
  await page.context().addCookies([{ ...cookie, value }]);
}

/** No password and no name, as after a sign-up by email. */
async function leaveOnlyTheEmailedCode() {
  await withOwnerDb(async (db) => {
    const [user] = await db
      .update(users)
      .set({ passwordHash: null, name: null })
      .where(eq(users.email, email))
      .returning({ id: users.id });
    if (!user) throw new Error("The passkey person is missing.");
    await db
      .update(profiles)
      .set({ displayName: "" })
      .where(eq(profiles.id, user.id));
  });
}

/** The link from the mail. This browser did not ask for it: one press. */
async function signInByEmail(page: Page) {
  await page.goto("/login");
  await page.goto(await emailLinkForE2e(new URL(page.url()).origin, email));
  await page.getByRole("link", { name: "Open my account" }).click();
  await expect(page).toHaveURL(/\/bridge/, { timeout: 30_000 });
  expect(await signInProvider(page)).toBe("email");
}

/** What the switch on `/ops/auth` saves. The server notices within seconds. */
async function setOpsPasskeys(page: Page, enabled: boolean) {
  await withOwnerDb(async (db) => {
    const flag = { passkeysEnabled: enabled };
    await db
      .insert(platformRuntimeSettings)
      .values({ id: PLATFORM_RUNTIME_SETTINGS_ID, flags: flag })
      .onConflictDoUpdate({
        target: platformRuntimeSettings.id,
        set: {
          flags: sql`${platformRuntimeSettings.flags} || ${JSON.stringify(flag)}::jsonb`,
          updatedAt: new Date(),
        },
      });
  });
  await expect
    .poll(async () =>
      (await page.request.post("/api/auth/passkey/options")).status(),
    )
    .toBe(enabled ? 200 : 404);
}

async function removeLeftovers(page: Page) {
  const res = await page.request.get("/api/settings/passkeys");
  const { passkeys } = (await res.json()) as { passkeys: { id: string }[] };
  for (const { id } of passkeys) {
    await page.request.delete(`/api/settings/passkeys/${id}`, { data: {} });
  }
}

test.describe("passkeys", () => {
  test.beforeEach(async () => {
    email = `passkey-e2e-${Date.now()}@example.com`;
    await provisionE2eCaptainAccount(email, PASSWORD);
  });

  test("add one, sign in with it, delete it, and it no longer works", async ({
    page,
  }) => {
    const device = await addDevice(page);
    await signInWithPassword(page);
    await removeLeftovers(page);

    await page.goto("/settings/security#passkeys");
    // Streaming can leave a hidden second copy for a moment.
    const group = page.locator("#passkeys").filter({ visible: true });
    await group.getByTestId("passkey-add").click();
    await page.locator("#passkey-new-name").fill("Kitchen tablet");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Add passkey", exact: true })
      .click();
    await expect(group.getByText("Kitchen tablet")).toBeVisible();
    const list = group.locator("#passkey-list");
    await expect(list.getByText(/Not used yet/)).toBeVisible();

    // The sign-in page also waits quietly for the browser's own list. Hold the
    // device back until the click, so that only the button can answer.
    await setPresence(device, false);
    await page.context().clearCookies();
    await page.goto("/login");
    await expect(
      page.locator('input[autocomplete="email webauthn"]'),
    ).toHaveCount(1);
    await page.getByTestId("login-passkey").click();
    await setPresence(device, true);
    await expect(page).toHaveURL(/\/bridge/, { timeout: 30_000 });
    expect(await signInProvider(page)).toBe("passkey");

    await page.goto("/settings/security#passkeys");
    await expect(list.getByText(/Last used/)).toBeVisible();
    await group.getByRole("button", { name: "Edit: Kitchen tablet" }).click();
    await page.getByRole("button", { name: "Delete passkey" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect(group.getByText("Kitchen tablet")).toHaveCount(0);

    // The device still has its half. The account no longer knows it.
    await setPresence(device, false);
    await page.context().clearCookies();
    await page.goto("/login");
    await page.getByTestId("login-passkey").waitFor();
    await page.getByTestId("login-passkey").click();
    await setPresence(device, true);
    await expect(page.getByText(/couldn’t confirm this passkey/)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);

    // The way back in is still there.
    await setPresence(device, false);
    await signInWithPassword(page);
    expect(await signInProvider(page)).toBe("credentials");
  });

  test("Ops off: no way in and none to add, and the saved one works again after", async ({
    page,
  }) => {
    const device = await addDevice(page);
    await signInWithPassword(page);
    await removeLeftovers(page);
    await page.goto("/settings/security#passkeys");
    const group = page.locator("#passkeys").filter({ visible: true });
    await group.getByTestId("passkey-add").click();
    await page.locator("#passkey-new-name").fill("Kitchen tablet");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Add passkey", exact: true })
      .click();
    await expect(group.getByText("Kitchen tablet")).toBeVisible();

    try {
      await setOpsPasskeys(page, false);
      await page.reload();
      await expect(
        group.getByText(/Passkeys are switched off for now/),
      ).toBeVisible();
      await expect(group.getByText("Kitchen tablet")).toBeVisible();
      await expect(group.getByTestId("passkey-add")).toHaveCount(0);

      await setPresence(device, false);
      await page.context().clearCookies();
      await page.goto("/login");
      await expect(page.locator('input[type="email"]')).toBeVisible();
      await expect(page.getByTestId("login-passkey")).toHaveCount(0);
      await expect(
        page.locator('input[autocomplete="email webauthn"]'),
      ).toHaveCount(0);
    } finally {
      await setOpsPasskeys(page, true);
    }

    await page.goto("/login");
    await page.getByTestId("login-passkey").click();
    await setPresence(device, true);
    await expect(page).toHaveURL(/\/bridge/, { timeout: 30_000 });
    expect(await signInProvider(page)).toBe("passkey");
    await removeLeftovers(page);
  });

  test("an old sign-in: confirms with a passkey, for one change, and stays signed in", {
    tag: "@fast",
  }, async ({ page }) => {
    const device = await addDevice(page);
    // Before the first page: the app remembers for a minute who has a password,
    // and with one the email form asks for that instead.
    await leaveOnlyTheEmailedCode();
    await signInByEmail(page);
    await page.goto("/settings/security#passkeys");
    const group = page.locator("#passkeys").filter({ visible: true });
    await group.getByTestId("passkey-add").click();
    await page.locator("#passkey-new-name").fill("Kitchen tablet");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Add passkey", exact: true })
      .click();
    await expect(group.getByText("Kitchen tablet")).toBeVisible();

    await ageSignIn(page);
    const before = (await readSession(page)).token;
    await page.goto("/settings/security");
    const change = page
      .locator("main")
      .getByRole("button", { name: "Change: Email", exact: true })
      .first();
    const question = page.getByRole("alertdialog");
    const confirm = question.getByTestId("confirm-with-passkey");
    const newEmail = page.locator("#profile-new-email");

    // Closed while the device waits: no error, and nothing opens.
    await setPresence(device, false);
    await change.click();
    await expect(question).toContainText("Is it you?");
    await confirm.click();
    await question.getByRole("button", { name: "Cancel" }).click();
    await expect(question).toHaveCount(0);
    await expect(newEmail).toHaveCount(0);

    await setPresence(device, true);
    await change.click();
    await confirm.click();
    await newEmail.fill(`new-${email}`);
    await page.getByRole("button", { name: "Send link" }).click();
    await expect(
      page.getByTestId("pending-email-change").filter({ visible: true }),
    ).toBeVisible();

    // Same session, same sign-in time, and the next change asks again.
    const { token } = await readSession(page);
    expect(token.sid).toBe(before.sid);
    expect(token.signInAt).toBe(before.signInAt);
    expect(await signInProvider(page)).toBe("email");
    const next = await page.request.patch("/api/settings/email", {
      data: { newEmail: `other-${email}` },
    });
    expect(next.status()).toBe(403);
    expect(await next.json()).toMatchObject({
      code: "RECENT_SIGN_IN_REQUIRED",
    });
  });

  test("asks for a name, then offers a passkey, each until the first no", async ({
    page,
  }) => {
    await addDevice(page);
    await leaveOnlyTheEmailedCode();
    await signInByEmail(page);
    await removeLeftovers(page);
    await page.reload();

    // One quiet line at a time: the name comes first.
    const name = page.getByTestId("name-prompt").filter({ visible: true });
    const offer = page.getByTestId("passkey-offer");
    await expect(name).toBeVisible();
    await expect(offer).toHaveCount(0);
    await name.getByRole("button", { name: "Don’t ask again" }).click();
    await expect(name).toHaveCount(0);

    await expect(offer).toBeVisible();
    await expect(
      offer.getByRole("link", { name: "or set a password" }),
    ).toHaveAttribute("href", "/settings/security?password=1");
    await offer.getByRole("button", { name: "No, do not ask again" }).click();
    await expect(offer).toHaveCount(0);

    // Not after a reload, and not after the next emailed sign-in either.
    await page.context().clearCookies();
    await signInByEmail(page);
    const asked = await page.request.get("/api/settings/passkeys/offer");
    expect(await asked.json()).toMatchObject({ show: false });
    await expect(offer).toHaveCount(0);
    await expect(name).toHaveCount(0);
  });

  test("saves the name on Home and adds a passkey with one press", async ({
    page,
  }) => {
    await addDevice(page);
    await leaveOnlyTheEmailedCode();
    await signInByEmail(page);
    await removeLeftovers(page);
    await page.reload();

    const name = page.getByTestId("name-prompt").filter({ visible: true });
    await name.getByLabel("What should we call you?").fill("Mia");
    await name.getByRole("button", { name: "Save" }).click();
    await expect(name).toHaveCount(0);

    const offer = page.getByTestId("passkey-offer");
    await offer.getByRole("button", { name: "Add passkey" }).click();
    await expect(offer).toHaveCount(0);
    const saved = await page.request.get("/api/settings/passkeys");
    expect(
      ((await saved.json()) as { passkeys: unknown[] }).passkeys,
    ).toHaveLength(1);

    await page.reload();
    await expect(name).toHaveCount(0);
    await removeLeftovers(page);
  });
});
