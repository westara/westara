import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonError } from "@/lib/auth/api-response";
import {
  AuthRateLimitError,
  assertWithinAuthRateLimit,
  recordAuthAttempt,
  retryAfterMinutes,
} from "@/lib/auth/throttle";
import { createReferralOauthPending } from "@/lib/captain/referral/referral";
import { logger } from "@/lib/logger";
import { getClientIp } from "@/lib/request-ip";

const bodySchema = z.object({ code: z.string().max(16) }).strict();

/**
 * Stores a referral code server-side for the OAuth hop.
 * The response ticket is not proof the code exists.
 */
export async function POST(request: Request) {
  const ip = getClientIp(request.headers) ?? "unknown";
  try {
    await assertWithinAuthRateLimit("referral_pending", ip);
  } catch (error) {
    if (error instanceof AuthRateLimitError) {
      return jsonError(
        `Too many attempts. Try again in ${retryAfterMinutes(error)} minutes.`,
        429,
        { code: "RATE_LIMIT" },
      );
    }
    throw error;
  }

  await recordAuthAttempt("referral_pending", ip);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return jsonError("Invalid request", 400);
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return jsonError("Invalid request", 400);

  try {
    const ticket = await createReferralOauthPending(parsed.data.code);
    return NextResponse.json({ ticket });
  } catch (error) {
    logger.error("referral.pending_failed", {
      message: error instanceof Error ? error.message : "failed",
    });
    return NextResponse.json({ ticket: null });
  }
}
