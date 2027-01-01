import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt, ne } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { revokeOtherCaptainSessionsInTx } from "@/lib/auth/captain-sessions";
import {
  scheduleEmailChangeNotice,
  sendEmailChangeLink,
} from "@/lib/auth/email-change-letters";
import { VERIFY_TOKEN_TTL_MS } from "@/lib/auth/email-verification-shared";
import type { RecentPersonProof } from "@/lib/auth/passkey-step-up";
import { verifyPasswordSafe } from "@/lib/auth/password";
import { consumeAuthAttemptBudget } from "@/lib/auth/throttle";
import { invalidateUserTokenVersionCache } from "@/lib/auth/token-version";
import {
  EMAIL_CHANGED_IDENTIFIER_PREFIX as DONE,
  deleteOpenEmailChange,
  deleteOutstandingVerificationTokens,
  EMAIL_CHANGE_IDENTIFIER_PREFIX as OPEN,
  tokensStartingWith,
} from "@/lib/auth/verification-token-cleanup";
import { withServiceDb, withServiceDbTransaction } from "@/lib/db";
import { users, verificationTokens } from "@/lib/db/auth-schema";
import type { CaptainDb } from "@/lib/db/connection";
import { isPostgresUniqueViolation } from "@/lib/db/postgres-error-shared";
import { logger } from "@/lib/logger";
import { scheduleServerAfter } from "@/lib/server-after";

/**
 * A new sign-in email takes over only once somebody opened the link sent to it
 * and showed that the account is theirs: signed in, or with its password. Until
 * then the old address keeps working, so a typo changes nothing and a stranger
 * who gets the letter cannot use it. An account without a password signs in
 * first and then comes back to the link.
 *
 * The open change lives in `verification_tokens` next to the other links:
 * `email-change:<user>:<new address>`. A used link becomes `email-changed:…`,
 * so opening it again says "done" instead of "expired".
 *
 * Hosted only. A self-hosted server sends no email: see `changeCaptainEmail`.
 */
/** Labelled, so this can never be read as another kind of link. */
function storedHash(token: string): string {
  return createHash("sha256").update(`${OPEN}${token}`).digest("hex");
}

function parseIdentifier(
  identifier: string,
): { userId: string; email: string } | null {
  const match = /^email-changed?:([0-9a-f-]{36}):(.+)$/.exec(identifier);
  return match?.[1] && match[2] ? { userId: match[1], email: match[2] } : null;
}

async function addressTaken(
  db: CaptainDb,
  email: string,
  userId: string,
): Promise<boolean> {
  const [other] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, email), ne(users.id, userId)))
    .limit(1);
  return other != null;
}

export async function cancelEmailChange(userId: string): Promise<void> {
  await withServiceDb((db) => deleteOpenEmailChange(db, userId));
}

/** The address that waits for its confirmation, if there is one. */
export async function pendingEmailChange(
  userId: string,
): Promise<string | null> {
  const [row] = await withServiceDb((db) =>
    db
      .select({ identifier: verificationTokens.identifier })
      .from(verificationTokens)
      .where(
        and(
          tokensStartingWith(`${OPEN}${userId}:`),
          gt(verificationTokens.expires, new Date()),
        ),
      )
      .limit(1),
  );
  return row ? (parseIdentifier(row.identifier)?.email ?? null) : null;
}

/** Earlier links to the same address stay good. A new address replaces them. */
async function sendLink(userId: string, email: string): Promise<void> {
  if (!(await consumeAuthAttemptBudget("verification_email_send", email))) {
    throw new DomainError("RATE_LIMITED");
  }
  const identifier = `${OPEN}${userId}:${email}`;
  const token = randomBytes(32).toString("hex");
  const hashed = storedHash(token);
  const now = Date.now();
  await withServiceDbTransaction(async (db) => {
    await db
      .delete(verificationTokens)
      .where(
        and(
          tokensStartingWith("email-change"),
          lt(verificationTokens.expires, new Date(now)),
        ),
      );
    await db
      .delete(verificationTokens)
      .where(
        and(
          tokensStartingWith(`${OPEN}${userId}:`),
          ne(verificationTokens.identifier, identifier),
        ),
      );
    await db.insert(verificationTokens).values({
      identifier,
      token: hashed,
      expires: new Date(now + VERIFY_TOKEN_TTL_MS),
    });
  });
  if (await sendEmailChangeLink({ userId, email, token })) return;
  await withServiceDb((db) =>
    db.delete(verificationTokens).where(eq(verificationTokens.token, hashed)),
  );
  throw new DomainError("EMAIL_SEND_FAILED");
}

/**
 * Ask for a new sign-in email. The password proves the person. An account
 * without one takes a recent sign-in or "Confirm with passkey". Two-factor is
 * checked by the caller.
 */
export async function requestEmailChange(input: {
  userId: string;
  newEmail: string;
  currentPassword?: string;
  person: RecentPersonProof;
}): Promise<{ pendingEmail: string }> {
  const { userId, person } = input;
  const email = input.newEmail.trim().toLowerCase();
  const [user] = await withServiceDb((db) =>
    db
      .select({ email: users.email, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
  );
  if (!user) throw new DomainError("USER_NOT_FOUND");
  if (user.passwordHash) {
    const right = await verifyPasswordSafe(
      input.currentPassword ?? "",
      user.passwordHash,
    );
    if (!right) throw new DomainError("INVALID_CURRENT_PASSWORD");
  } else {
    await person.require();
  }
  if (email === user.email.toLowerCase()) {
    throw new DomainError("EMAIL_UNCHANGED");
  }
  if (await withServiceDb((db) => addressTaken(db, email, userId))) {
    throw new DomainError("EMAIL_EXISTS");
  }
  if (!user.passwordHash) await person.spend();
  await sendLink(userId, email);
  scheduleEmailChangeNotice({ userId, newEmail: email });
  logger.info("auth.email_change.requested", { userId });
  return { pendingEmail: email };
}

export async function resendEmailChange(
  userId: string,
): Promise<{ pendingEmail: string }> {
  const email = await pendingEmailChange(userId);
  if (!email) throw new DomainError("EMAIL_CHANGE_NOT_FOUND");
  await sendLink(userId, email);
  return { pendingEmail: email };
}

export type EmailChangeLink = {
  state: "open" | "done";
  userId: string;
  email: string;
  /** What the account signs in with today. Never show it to a link holder. */
  currentEmail: string;
  hasPassword: boolean;
};

/** Read only. Opening the page must not use up the link: mail scanners do. */
export async function readEmailChangeLink(
  token: string,
): Promise<EmailChangeLink | null> {
  const [row] = await withServiceDb((db) =>
    db
      .select({ identifier: verificationTokens.identifier })
      .from(verificationTokens)
      .where(
        and(
          eq(verificationTokens.token, storedHash(token)),
          gt(verificationTokens.expires, new Date()),
        ),
      )
      .limit(1),
  );
  const change = row ? parseIdentifier(row.identifier) : null;
  if (!row || !change) return null;
  const [user] = await withServiceDb((db) =>
    db
      .select({ email: users.email, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, change.userId))
      .limit(1),
  );
  if (!user) return null;
  const done = row.identifier.startsWith(DONE);
  // Moved on to another address since: this link has nothing left to say.
  if (done && user.email !== change.email) return null;
  return {
    state: done ? "done" : "open",
    ...change,
    currentEmail: user.email,
    hasPassword: user.passwordHash != null,
  };
}

export type EmailChangeOutcome =
  | {
      kind: "confirmed";
      userId: string;
      email: string;
      previousEmail: string;
      tokenVersion: number;
    }
  | { kind: "password_required" | "wrong_password" | "taken" | "invalid" };

/**
 * Move the account to the confirmed address. The browser that confirms stays
 * signed in, every other one signs in again. Passkeys, Google, Apple and
 * connected AI apps stay: the person is the same.
 */
export async function confirmEmailChange(input: {
  token: string;
  password?: string;
  /** The signed-in browser, if any. Only the account's own one counts. */
  session: { userId: string; sid: string | null } | null;
}): Promise<EmailChangeOutcome> {
  const hashed = storedHash(input.token);
  let outcome: EmailChangeOutcome;
  try {
    outcome = await withServiceDbTransaction((tx) =>
      moveAccount(tx, hashed, input),
    );
  } catch (error) {
    // Somebody signed up with the address in the same moment.
    if (!isPostgresUniqueViolation(error)) throw error;
    outcome = { kind: "taken" };
  }
  if (outcome.kind !== "confirmed") return outcome;
  const { userId, previousEmail } = outcome;
  invalidateUserTokenVersionCache(userId);
  // Invoices follow. Stripe being down never undoes the change.
  scheduleServerAfter("billing.stripe_customer_email", async () => {
    const { moveStripeCustomerEmail } = await import(
      "@/lib/billing/stripe-customer-email"
    );
    await moveStripeCustomerEmail({ userId, previousEmail });
  });
  const { revalidateCaptainProfileCaches } = await import(
    "@/lib/captain/profile/invalidate-profile-caches"
  );
  await revalidateCaptainProfileCaches(userId);
  logger.info("auth.email_change.confirmed", { userId });
  return outcome;
}

async function moveAccount(
  tx: CaptainDb,
  hashed: string,
  input: Parameters<typeof confirmEmailChange>[0],
): Promise<EmailChangeOutcome> {
  const openLink = () =>
    tx
      .select({ identifier: verificationTokens.identifier })
      .from(verificationTokens)
      .where(
        and(
          tokensStartingWith(OPEN),
          eq(verificationTokens.token, hashed),
          gt(verificationTokens.expires, new Date()),
        ),
      )
      .limit(1);
  const [found] = await openLink();
  const change = found ? parseIdentifier(found.identifier) : null;
  if (!change) return { kind: "invalid" };
  const { userId, email } = change;
  const [user] = await tx
    .select({ email: users.email, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
    .for("update");
  if (!user) return { kind: "invalid" };
  // The account first, then the link, as a new password does: neither can block
  // the other. Whoever came first may have used or deleted the link.
  const [held] = await openLink().for("update");
  if (!held) return { kind: "invalid" };

  const signedIn = input.session?.userId === userId;
  if (!signedIn) {
    if (!input.password) return { kind: "password_required" };
    if (!(await verifyPasswordSafe(input.password, user.passwordHash))) {
      return { kind: "wrong_password" };
    }
  }
  if (await addressTaken(tx, email, userId)) return { kind: "taken" };

  const kept = await revokeOtherCaptainSessionsInTx(tx, {
    userId,
    keepSid: signedIn ? (input.session?.sid ?? null) : null,
  });
  // Signed out from another device a moment ago. Nothing was written.
  if (!kept) return { kind: "password_required" };

  await tx
    .update(users)
    .set({ email, emailVerified: new Date(), emailVerifiedByLink: true })
    .where(eq(users.id, userId));
  // Links and codes on their way to either address are void.
  await deleteOutstandingVerificationTokens(tx, user.email);
  await deleteOutstandingVerificationTokens(tx, email);
  await tx
    .update(verificationTokens)
    .set({ identifier: `${DONE}${userId}:${email}` })
    .where(eq(verificationTokens.token, hashed));
  await deleteOpenEmailChange(tx, userId);
  const { resetNotesConsentOnEmailChange } = await import(
    "@/lib/captain/comms/email-notes-consent"
  );
  await resetNotesConsentOnEmailChange(userId, tx);
  return {
    kind: "confirmed",
    userId,
    email,
    previousEmail: user.email,
    tokenVersion: kept.tokenVersion,
  };
}
