-- Backfill email_verified_by_link from a consumed signup verification token.
-- verifyEmailToken stores that click as identifier `verified:<lowercase email>`
-- and writes the flag on users.email equal to that lowercase address.
-- A case-variant, a second account that only shares the address, or an
-- account created after the click did not click that link.
-- The consumed marker's expires is the click plus 24 hours.
-- email_verified alone is not a click (OAuth, admin, seed, import) and stays null.
-- Idempotent: a second run updates nothing.

UPDATE "users" AS u
SET "email_verified_by_link" = true
WHERE u."email_verified_by_link" IS DISTINCT FROM true
  AND u."email" = lower(u."email")
  AND NOT EXISTS (
    SELECT 1
    FROM "users" AS other
    WHERE other."id" <> u."id"
      AND lower(other."email") = u."email"
  )
  AND EXISTS (
    SELECT 1
    FROM "profiles" AS p
    WHERE p."id" = u."id"
      AND p."created_at" <= (
        SELECT min(vt."expires") - interval '24 hours'
        FROM "verification_tokens" AS vt
        WHERE vt."identifier" = 'verified:' || u."email"
      )
  );
