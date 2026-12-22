import "server-only";

import { withOwnerDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

import type {
  EmailNotesConfirmMethod,
  EmailNotesConsentSource,
  EmailNotesConsentStatus,
} from "./email-notes-consent-shared";

export const EMAIL_NOTES_AUDIT_ACTIONS = {
  optIn: "comms.email_consent",
  confirm: "comms.email_confirm",
  withdraw: "comms.email_withdraw",
  dismiss: "comms.email_prompt_dismiss",
} as const;

type EmailNotesAuditInput = {
  userId: string;
  action: (typeof EMAIL_NOTES_AUDIT_ACTIONS)[keyof typeof EMAIL_NOTES_AUDIT_ACTIONS];
  status: EmailNotesConsentStatus;
  source: EmailNotesConsentSource | null;
  consentVersion: string;
  /** Exact catalog sentence. Null on withdraw / dismiss. */
  checkboxText?: string | null;
  confirmMethod?: EmailNotesConfirmMethod | null;
  policyVersion?: string | null;
};

/** Best-effort — never throw into signup / confirm / profile. */
export async function recordEmailNotesAudit(
  input: EmailNotesAuditInput,
): Promise<void> {
  try {
    await withOwnerDb(async (db) => {
      await db.insert(auditLog).values({
        userId: input.userId,
        action: input.action,
        entityType: "email_consent",
        entityId: input.userId,
        metadata: {
          status: input.status,
          source: input.source,
          consentVersion: input.consentVersion,
          checkboxText: input.checkboxText ?? null,
          confirmMethod: input.confirmMethod ?? null,
          policyVersion: input.policyVersion ?? null,
        },
      });
    });
  } catch (error) {
    logger.error("comms.email_notes.audit_failed", {
      userId: input.userId,
      action: input.action,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
