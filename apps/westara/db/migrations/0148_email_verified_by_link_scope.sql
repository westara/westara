-- Undo a link-verified backfill that marked the wrong account.
-- The click is `verified:<lowercase email>`. A case-variant did not click.
-- An account created after that marker's click (expires minus 24 hours)
-- owns the address now and did not click it either.
-- Idempotent: a second run updates nothing.

UPDATE "users" AS u
SET "email_verified_by_link" = NULL
WHERE u."email_verified_by_link" IS TRUE
  AND (
    (
      u."email" <> lower(u."email")
      AND EXISTS (
        SELECT 1
        FROM "verification_tokens" AS vt
        WHERE vt."identifier" = 'verified:' || lower(u."email")
      )
    )
    OR EXISTS (
      SELECT 1
      FROM "verification_tokens" AS vt
      JOIN "profiles" AS p ON p."id" = u."id"
      WHERE vt."identifier" = 'verified:' || lower(u."email")
        AND p."created_at" > vt."expires" - interval '24 hours'
    )
  );
