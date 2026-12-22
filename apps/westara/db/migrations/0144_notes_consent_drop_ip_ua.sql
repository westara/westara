-- Stop keeping IP hash and raw user agent on notes consent proof.
-- Columns stay nullable. Existing values are cleared. Notes-consent audit
-- metadata loses the same keys. Other audit actions are untouched.
-- Idempotent.

UPDATE "email_consent"
SET "ip_hash" = NULL,
    "user_agent" = NULL
WHERE "ip_hash" IS NOT NULL
   OR "user_agent" IS NOT NULL;
--> statement-breakpoint
UPDATE "audit_log"
SET "metadata" = (
  "metadata"
  - 'ip'
  - 'ipHash'
  - 'ip_hash'
  - 'userAgent'
  - 'user_agent'
  - 'rawUserAgent'
  - 'raw_user_agent'
)
WHERE "action" IN (
  'comms.email_consent',
  'comms.email_confirm',
  'comms.email_withdraw',
  'comms.email_prompt_dismiss'
)
AND "metadata" IS NOT NULL
AND (
  "metadata" ? 'ip'
  OR "metadata" ? 'ipHash'
  OR "metadata" ? 'ip_hash'
  OR "metadata" ? 'userAgent'
  OR "metadata" ? 'user_agent'
  OR "metadata" ? 'rawUserAgent'
  OR "metadata" ? 'raw_user_agent'
);
