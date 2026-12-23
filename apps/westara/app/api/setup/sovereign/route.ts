import { timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { resolveAuthEmailLocale } from "@/lib/auth/auth-email-locale";
import { bootstrapNewCaptainAccount } from "@/lib/auth/bootstrap-new-captain-account";
import { getPasswordPolicyError, hashPassword } from "@/lib/auth/password";
import {
  AuthRateLimitError,
  assertWithinAuthRateLimit,
  recordAuthAttempt,
  retryAfterMinutes,
} from "@/lib/auth/throttle";
import { withServiceDbTransaction } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { isSovereign } from "@/lib/deployment/mode";
import { countUsers } from "@/lib/entitlements/household";
import { toCaptainUiLocale } from "@/lib/i18n/app-request-locale-shared";
import { logger } from "@/lib/logger";
import { completeOnboarding } from "@/lib/onboarding/onboarding-service";
import { getClientIp } from "@/lib/request-ip";
import { sovereignSetupSchema } from "@/lib/validations/onboarding";

/** Fixed advisory lock id so concurrent first-boot setup calls serialize cleanly. */
const SOVEREIGN_SETUP_LOCK_ID = 7_283_004;

function setupTokenMatches(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);

  if (!isSovereign()) {
    return jsonError("Sovereign setup only", 404, { requestId });
  }

  if ((await countUsers()) > 0) {
    return jsonError("Setup already completed", 409, { requestId });
  }

  const ip = getClientIp(request.headers) ?? "unknown";
  try {
    await assertWithinAuthRateLimit("register", ip);
  } catch (error) {
    if (error instanceof AuthRateLimitError) {
      return jsonError(
        `Too many attempts. Try again in ${retryAfterMinutes(error)} minutes.`,
        429,
        { requestId, code: "RATE_LIMIT" },
      );
    }
    throw error;
  }

  let body: ReturnType<typeof sovereignSetupSchema.parse>;
  try {
    body = sovereignSetupSchema.parse(await request.json());
  } catch {
    return jsonError("Invalid request", 400, { requestId });
  }

  await recordAuthAttempt("register", ip);

  const expectedToken = process.env.SOVEREIGN_SETUP_TOKEN?.trim();
  if (expectedToken) {
    const provided = body.setupToken?.trim() ?? "";
    if (!provided || !setupTokenMatches(expectedToken, provided)) {
      return jsonError("Invalid setup code.", 403, {
        requestId,
        code: "INVALID_SETUP_TOKEN",
      });
    }
  }

  const policyError = getPasswordPolicyError(body.password, {
    email: body.email,
  });
  if (policyError) {
    return jsonError(policyError, 400, { requestId });
  }

  const locale = toCaptainUiLocale(await resolveAuthEmailLocale());
  const normalizedEmail = body.email.trim().toLowerCase();
  const displayName = body.displayName.trim();

  try {
    // Hash before acquiring the DB lock so the transaction stays sub-millisecond.
    const passwordHash = await hashPassword(body.password);

    // Atomic zero-user claim + insert so two concurrent setup requests cannot race.
    const user = await withServiceDbTransaction(async (db) => {
      await db.execute(
        sql`SELECT pg_advisory_xact_lock(${SOVEREIGN_SETUP_LOCK_ID})`,
      );
      const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users);
      if ((row?.count ?? 0) > 0) return null;

      const [created] = await db
        .insert(users)
        .values({
          email: normalizedEmail,
          name: displayName,
          emailVerified: new Date(),
          passwordHash,
        })
        .returning({
          id: users.id,
          email: users.email,
          name: users.name,
        });
      return created ?? null;
    });

    if (!user) {
      return jsonError("Setup already completed", 409, { requestId });
    }

    await bootstrapNewCaptainAccount(user.id, {
      email: normalizedEmail,
      displayName,
      locale,
    });

    const result = await completeOnboarding(user.id, {
      profile: {
        displayName,
        baseCurrency: body.baseCurrency ?? "EUR",
        timezone: body.timezone ?? "Europe/Berlin",
      },
      portfolioChoice: "fresh",
    });

    logger.info("setup.sovereign.completed", { userId: user.id, requestId });

    return jsonOk(
      {
        ok: true,
        email: user.email,
        redirectTo: result.redirectTo,
      },
      requestId,
    );
  } catch (err) {
    const code = err instanceof Error ? err.message : "UNKNOWN";
    if (code === "EMAIL_EXISTS") {
      return jsonError("Setup already completed", 409, { requestId });
    }
    logger.error("setup.sovereign.failed", { code, requestId });
    return jsonError("Setup failed", 500, { requestId });
  }
}
