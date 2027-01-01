import "server-only";

import type { CaptainEmailResult } from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";

/**
 * Handle the send result for the new-device sign-in mail. Returns true when
 * the mail went out. No mail provider (`configured: false`, always the case
 * on a self-hosted install) is a normal setup, not an error: skip silently.
 * A configured provider that fails still logs.
 */
export function handleNewSignInEmailResult(
  userId: string,
  result: CaptainEmailResult,
): boolean {
  if (result.ok) return true;
  if (!result.configured) return false;
  logger.error("auth.new_sign_in_email_failed", {
    userId,
    message: result.error,
  });
  return false;
}
