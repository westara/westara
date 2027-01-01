import { createHash, randomBytes } from "node:crypto";

import { expect, type Page } from "@playwright/test";

import { buildMagicLinkConfirmUrl } from "@/lib/auth/magic-link";
import { withOwnerDb } from "@/lib/db";
import { verificationTokens } from "@/lib/db/auth-schema";

/**
 * The link from the mail. E2E sends no mail, so this stores a one-time token
 * the way NextAuth does (sha256 of token + secret) and builds the same address
 * the letter would carry.
 */
export async function emailLinkForE2e(
  origin: string,
  email: string,
  callbackPath = "/bridge",
): Promise<string> {
  const secret = process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET ?? "";
  const token = randomBytes(32).toString("hex");
  await withOwnerDb((db) =>
    db.insert(verificationTokens).values({
      identifier: email.trim().toLowerCase(),
      token: createHash("sha256").update(`${token}${secret}`).digest("hex"),
      expires: new Date(Date.now() + 60 * 60 * 1000),
    }),
  );
  const callback = new URL("/api/auth/callback/email", origin);
  callback.searchParams.set("callbackUrl", new URL(callbackPath, origin).href);
  callback.searchParams.set("token", token);
  callback.searchParams.set("email", email.trim().toLowerCase());
  return buildMagicLinkConfirmUrl(callback.toString(), { newAccount: true });
}

/**
 * The form was sent. The code field opens on the same card; the earlier flow
 * repeats the address on an inbox step. Both look the same for every address.
 */
export async function expectEmailLinkSent(
  page: Page,
  email: string,
): Promise<void> {
  await expect(
    page
      .locator("#auth-email-code")
      .or(page.getByText(email, { exact: true }))
      .first(),
  ).toBeVisible({ timeout: 30_000 });
}

/** Sign up the way a person does: one email, then the link in the same browser. */
export async function signUpByEmailLinkForE2e(
  page: Page,
  email: string,
): Promise<void> {
  await page.goto("/sign-up");
  const field = page.locator("#signup-email");
  await field.fill(email);
  await expect(field).toHaveValue(email);
  await field.press("Enter");
  await expectEmailLinkSent(page, email);
  await page.goto(await emailLinkForE2e(new URL(page.url()).origin, email), {
    waitUntil: "domcontentloaded",
  });
}
