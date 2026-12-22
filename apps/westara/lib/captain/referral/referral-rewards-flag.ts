import "server-only";

import { policyReferralRewardsEnabled } from "@/lib/ops/platform-policy";
import { withPlatformPolicy } from "@/lib/ops/platform-runtime-settings";

/**
 * Server-side gate for the referral reward promise.
 * ON unless Ops stores false, or `REFERRAL_REWARDS_ENABLED` is false, 0, or no.
 */
export async function isReferralRewardsEnabled(): Promise<boolean> {
  return withPlatformPolicy(() => policyReferralRewardsEnabled());
}
