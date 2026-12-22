/**
 * Server: resolve Resend / Brevo env flags for Ops mail posture.
 * Metadata only — never returns API keys. No vendor calls.
 */
import "server-only";

import { isValidResendApiKey } from "@/lib/auth/email-provider-shared";
import { isBrevoConfigured } from "@/lib/email/brevo-client";
import {
  buildMailPostureReport,
  type OpsMailPostureReport,
} from "@/lib/ops/mail-posture-shared";

export function buildOpsMailPostureReport(): OpsMailPostureReport {
  return buildMailPostureReport({
    generatedAt: new Date().toISOString(),
    resendApiKeySet: isValidResendApiKey(process.env.RESEND_API_KEY),
    emailFrom: process.env.EMAIL_FROM,
    emailReplyTo: process.env.EMAIL_REPLY_TO,
    brevoApiKeySet: isBrevoConfigured(),
  });
}
