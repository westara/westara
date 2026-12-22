import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  mutateReferralShare,
  readReferralShare,
} from "@/lib/captain/referral/referral";
import { isReferralRewardPending } from "@/lib/captain/referral/referral-benefits-shared";
import { settleReferralRewardsForHousehold } from "@/lib/captain/referral/referral-reward-settle";
import { readReferralRewardLedgerForShare } from "@/lib/captain/referral/referral-reward-share";
import { isReferralRewardsEnabled } from "@/lib/captain/referral/referral-rewards-flag";
import { isSaaS } from "@/lib/deployment/mode";
import { getPrimaryHouseholdForUser } from "@/lib/entitlements/household";
import { getEntitlementsForUser } from "@/lib/entitlements/resolve";
import { resolveRequestAppLocale } from "@/lib/i18n/resolve-locale";
import { logger } from "@/lib/logger";
import { consumeUserRateLimit } from "@/lib/rate-limit";

const postSchema = z
  .object({
    action: z.enum(["regenerate", "disable", "enable"]),
  })
  .strict();

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  if (!isSaaS()) {
    return jsonApiError(
      { error: "Not found", code: "NOT_FOUND", requestId },
      404,
    );
  }

  try {
    const locale = await resolveRequestAppLocale();
    const household = await getPrimaryHouseholdForUser(userId);
    if (household) {
      try {
        await settleReferralRewardsForHousehold(household.id);
      } catch (error) {
        logger.error("referral.reward_settle_failed", {
          message: error instanceof Error ? error.message : "failed",
        });
      }
    }
    const share = await readReferralShare(userId, locale);
    if (!share) {
      return jsonApiError(
        { error: "Not found", code: "NOT_FOUND", requestId },
        404,
      );
    }
    const rewardsEnabled = await isReferralRewardsEnabled();
    const rewardPending = rewardsEnabled
      ? isReferralRewardPending(await getEntitlementsForUser(userId))
      : false;
    // The reward ledger is the server's side of the "Bis zu 12 Monate pro
    // Kalenderjahr" copy: it says how many months this household already got
    // this year and how many are left.
    const reward = rewardsEnabled
      ? await readReferralRewardLedgerForShare(userId)
      : null;
    return NextResponse.json({
      ok: true,
      share: { ...share, rewardPending, reward },
    });
  } catch (error) {
    return mapApiError(error, {
      route: "referral.share.get",
      userId,
      requestId,
      fallbackMessage: "Could not load the link.",
    });
  }
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  if (!isSaaS()) {
    return jsonApiError(
      { error: "Not found", code: "NOT_FOUND", requestId },
      404,
    );
  }

  let body: z.infer<typeof postSchema>;
  try {
    body = postSchema.parse(await request.json());
  } catch {
    return jsonApiError(
      { error: "Invalid body", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await consumeUserRateLimit(userId, "referral_code_change");
    const locale = await resolveRequestAppLocale();
    const share = await mutateReferralShare(userId, locale, body.action);
    if (!share) {
      return jsonApiError(
        { error: "Not found", code: "NOT_FOUND", requestId },
        404,
      );
    }
    return NextResponse.json({ ok: true, share });
  } catch (error) {
    return mapApiError(error, {
      route: "referral.share.post",
      userId,
      requestId,
      fallbackMessage: "Could not update the link.",
    });
  }
}
