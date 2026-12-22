import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { resolveAuthEmailLocale } from "@/lib/auth/auth-email-locale";
import { registerCaptainAccount } from "@/lib/auth/credentials";
import { getPasswordPolicyError } from "@/lib/auth/password";
import {
  AuthRateLimitError,
  assertWithinAuthRateLimit,
  recordAuthAttempt,
  retryAfterMinutes,
} from "@/lib/auth/throttle";
import { isSovereign } from "@/lib/deployment/mode";
import { countUsers } from "@/lib/entitlements/household";
import { toCaptainUiLocale } from "@/lib/i18n/app-request-locale-shared";
import { logger } from "@/lib/logger";
import { completeOnboarding } from "@/lib/onboarding/onboarding-service";
import { getClientIp } from "@/lib/request-ip";
import { sovereignSetupSchema } from "@/lib/validations/onboarding";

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

  const policyError = getPasswordPolicyError(body.password, {
    email: body.email,
  });
  if (policyError) {
    return jsonError(policyError, 400, { requestId });
  }

  const locale = toCaptainUiLocale(await resolveAuthEmailLocale());

  try {
    const user = await registerCaptainAccount({
      email: body.email,
      password: body.password,
      displayName: body.displayName,
      markEmailVerified: true,
      locale,
    });

    const result = await completeOnboarding(user.id, {
      profile: {
        displayName: body.displayName,
        baseCurrency: "EUR",
        timezone: "Europe/Berlin",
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
