-- Single-use captain 2FA session grants: insert-first consume on audit_log.
CREATE UNIQUE INDEX IF NOT EXISTS "audit_log_two_factor_grant_jti_uidx"
  ON "audit_log" ("entity_type")
  WHERE "action" = 'auth_two_factor_grant_used';
