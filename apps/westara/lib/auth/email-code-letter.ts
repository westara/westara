import "server-only";

import type { AuthEmailCode } from "@/lib/auth/auth-email-copy-shared";
import { peekEmailCodeBrowserKey } from "@/lib/auth/auth-request-context";
import { issueEmailCode } from "@/lib/auth/email-code";
import { emailCodeCopy } from "@/lib/auth/email-code-copy-shared";
import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";
import { logger } from "@/lib/logger";

/** A letter without a code still has its link, so a failure only drops the code. */
export async function emailCodeForLetter(
  email: string,
  locale: AppRequestLocale,
): Promise<AuthEmailCode | undefined> {
  const browserKey = peekEmailCodeBrowserKey();
  if (!browserKey) return undefined;
  try {
    const code = await issueEmailCode({ email, browserKey });
    return { ...emailCodeCopy(locale), code };
  } catch (error) {
    logger.error("auth.email_code.issue_failed", {
      message: error instanceof Error ? error.message : "failed",
    });
    return undefined;
  }
}
